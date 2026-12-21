"""Train, validate and freeze independent bank models. No data download or remote inference."""

import argparse
import os
import time
from pathlib import Path
import json
import joblib
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier, DMatrix
from threadpoolctl import threadpool_limits

from .data import BANKS, generate, arrays
from .risk import ACCOUNT, PAY, decide

HOME = Path(os.environ.get("SENTRIX_HOME", ".sentrix")).resolve()
FEATURE_VERSION = "local-1"
POLICY_VERSION = "design-a-2"
LABEL_VERSION = "review-1"


def ap(y, scores):
    return round(float(average_precision_score(y, scores)), 5) if len(set(y)) == 2 else None


def split(x, full):
    return x if full else x[:, :-2]


def fit_task(rows, task, cutoff, seed, additions=()):
    x, y, day, review = arrays(rows)
    fit = (day <= cutoff) & (review <= cutoff)
    cal = (day >= 51) & (day <= 60) & (review <= 60)
    valid = (day >= 61) & (day <= 75) & (review <= 75)
    train_x, train_y = x[fit], y[fit]
    if additions:
        train_x = np.concatenate(
            [train_x, np.asarray([r["features"] for r in additions], dtype=np.float32)]
        )
        train_y = np.concatenate([train_y, [r["label"] for r in additions]]).astype("int32")
    if min(np.bincount(train_y, minlength=2)) < 25 or min(np.bincount(y[cal], minlength=2)) < 4:
        raise ValueError(
            f"Inconclusive {task} sample. Need both mature classes for fit and calibration."
        )
    anomaly = IsolationForest(n_estimators=36, max_samples=256, random_state=seed, n_jobs=1)
    anomaly.fit(split(train_x, task == "M"))

    def augmented(a, full):
        return np.column_stack([split(a, full), -anomaly.score_samples(split(a, task == "M"))]).astype(
            "float32"
        )

    options = []
    for full in ([True, False] if task == "T" else [True]):
        tx = augmented(train_x, full)
        vals = augmented(x[valid], full)
        booster = XGBClassifier(
            n_estimators=55,
            max_depth=4,
            min_child_weight=4,
            learning_rate=0.13,
            subsample=0.91,
            colsample_bytree=0.92,
            reg_lambda=2,
            tree_method="hist",
            objective="binary:logistic",
            n_jobs=2,
            random_state=seed,
        )
        booster.fit(tx, train_y)
        calibration = LogisticRegression().fit(
            booster.predict(augmented(x[cal], full), output_margin=True).reshape(-1, 1), y[cal]
        )
        vs = calibration.predict_proba(booster.predict(vals, output_margin=True).reshape(-1, 1))[:, 1]
        options.append((ap(y[valid], vs) or 0.0, full, booster, calibration, vs, tx))
    best, full, boost, calibrator, vs, tx = max(options, key=lambda m: m[0])
    scale = StandardScaler().fit(tx)
    baseline = LogisticRegression(max_iter=500).fit(scale.transform(tx), train_y)
    val_y = y[valid]
    # Operating points fixed before the evaluation fold. Limit elevated-risk volume and false alerts.
    negative = vs[val_y == 0]
    medium = float(max(0.08, np.quantile(negative, 0.975), np.quantile(vs, 0.95)))
    medium = min(0.89, medium)
    high = min(0.9999, max(0.6, medium + 0.07, float(np.quantile(negative, 0.997))))
    if task == "M":
        high = min(0.95, max(0.35, float(np.quantile(negative, 0.99))))
        medium = high * 0.5
    model = dict(
        task=task,
        forest=anomaly,
        full=full,
        booster=boost,
        calibrator=calibrator,
        scale=scale,
        baseline=baseline,
        knots=[0.0, medium, high, 1.0],
    )
    report = dict(
        task=task,
        fit=len(train_y),
        positives=int(train_y.sum()),
        reviewCutoff=cutoff,
        calibration=int(cal.sum()),
        validation=int(valid.sum()),
        validationAP=best,
        payeeFields=full if task == "T" else None,
        operatingPoints=[round(medium, 5), round(high, 5)],
        alternatives=[dict(optionalPayee=o[1], validationAP=o[0]) for o in options],
        extraReviews=len(additions),
    )
    return model, report


def infer(model, features, explain=False):
    x = np.asarray(features, dtype=np.float32)
    task = model["task"]
    anomaly = -model["forest"].score_samples(split(x, task == "M"))
    matrix = np.column_stack([split(x, model["full"]), anomaly]).astype("float32")
    boost = model["booster"]
    margin = boost.predict(matrix, output_margin=True)
    calibrated = model["calibrator"].predict_proba(margin.reshape(-1, 1))[:, 1]
    logistic = model["baseline"].predict_proba(model["scale"].transform(matrix))[:, 1]
    indices = np.floor(
        np.interp(calibrated, model["knots"], [0, 40, 75 if task == "T" else 80, 100])
    ).astype(int)
    if not explain:
        return indices, calibrated, logistic
    names = list((PAY if model["full"] else PAY[:-2]) if task == "T" else ACCOUNT) + [
        "isolation anomaly"
    ]
    values = boost.get_booster().predict(DMatrix(matrix, nthread=1), pred_contribs=True)
    assert np.allclose(values.sum(axis=1), margin, atol=0.0002)
    return [
        dict(
            score=int(indices[i]),
            anomaly=round(float(anomaly[i]), 4),
            calibrated=round(float(calibrated[i]), 5),
            baseline=round(float(logistic[i]), 5),
            margin=round(float(margin[i]), 5),
            bias=round(float(values[i, -1]), 5),
            contributions=[
                dict(
                    name=names[j],
                    value=round(float(matrix[i, j]), 3),
                    effect=round(float(values[i, j]), 5),
                )
                for j in np.argsort(-np.abs(values[i, :-1]))
            ],
        )
        for i in range(len(x))
    ]


def quality(truth, scores, raised, amounts, prompts, blocked):
    y = np.asarray(truth, dtype=bool)
    flag = np.asarray(raised, dtype=bool)
    money = np.array(amounts, dtype=np.float64)
    pos = int(y.sum())
    tp = int((y & flag).sum())
    return dict(
        n=len(y),
        frauds=pos,
        alerts=int(flag.sum()),
        detected=tp,
        precision=round(tp / max(1, int(flag.sum())), 4),
        recall=round(tp / max(pos, 1), 4),
        ap=ap(y, scores),
        weightedRecall=round(float(money[y & flag].sum() / max(1, money[y].sum())), 4),
        falsePer10k=round(10000 * int((~y & flag).sum()) / max(1, int((~y).sum())), 1),
        prompts=int(sum(prompts)),
        genuinePrompts=int((~y & prompts).sum()),
        stoppedFrauds=int((y & blocked).sum()),
        missed=int((y & ~flag).sum()),
    )


def evaluate(models, by_bank):
    variants = [[] for _ in range(4)]
    tasks = {}
    review = {}
    capacities = [[] for _ in variants]
    for bank in BANKS:
        tasks[bank] = {}
        for task in ("T", "M"):
            rows = [r for r in by_bank[bank][task] if r[2] >= 76]
            x, y, days, _ = arrays(rows)
            index, p, lr = infer(models[bank][task], x)
            tasks[bank][task] = dict(
                test=len(y), positive=int(y.sum()), xgbAP=ap(y, p), logisticAP=ap(y, lr)
            )
            if task == "M":
                accounts = {}
                for row, score in zip(rows, p):
                    key = (row[2], row[5])
                    prior = accounts.get(key, (-1, 0, False))
                    accounts[key] = (max(float(score), prior[0]), row[1], row[6])
                top = []
                for day in range(76, 91):
                    top.extend(
                        sorted(
                            [(key, v) for key, v in accounts.items() if key[0] == day],
                            key=lambda x: -x[1][0],
                        )[:5]
                    )
                targets = {k[1] for k, v in accounts.items() if v[1]}
                review[bank] = dict(
                    budgetPerDay=5,
                    slots=len(top),
                    distinct=len(targets),
                    found=len({k[1] for k, v in top if v[1]}),
                    merchantFalse=sum(1 for k, v in top if v[2] and not v[1]),
                )
                continue
            m_scores = infer(models[bank]["M"], [row[10] for row in rows])[0]
            for row, score, m, prob in zip(rows, index, m_scores, p):
                for mode, table in enumerate(variants):
                    first = decide(score, m, row[13], mode, row[7], row[8])
                    answer = "Receive a refund" if first["prompt"] and row[6] else None
                    d = decide(score, m, row[13], mode, row[7], row[8], reply=answer)
                    rank = {"Low": 0, "Medium": 1, "High": 2}[d["final"]] + float(prob)
                    capacities[mode].append((bank, row[2], rank, row[1]))
                    table.append(
                        (row[1], rank, d["final"] != "Low", row[5], d["prompt"], d["final"] == "High")
                    )
    results = []
    for rows, pool in zip(variants, capacities):
        result = quality(*zip(*rows))
        # Give each bank the same 10 daily investigation slots under each policy.
        chosen = []
        for b in BANKS:
            for day in range(76, 91):
                chosen.extend(
                    sorted((r for r in pool if r[0] == b and r[1] == day), key=lambda r: -r[2])[:10]
                )
        result.update(budget=len(chosen), topDetected=sum(r[3] for r in chosen))
        results.append(result)
    return dict(variants=results, tasks=tasks, accounts=review)


def train_version(data, cutoff, seed, examples=None):
    fitted, report = {}, {}
    for bank in BANKS:
        fitted[bank], report[bank] = {}, {}
        for task in ("T", "M"):
            model, stats = fit_task(
                data[bank][task], task, cutoff, seed, (examples or {}).get((bank, task), [])
            )
            fitted[bank][task] = model
            report[bank][task] = stats
    return fitted, report


def save(model, path):
    path.parent.mkdir(exist_ok=True, parents=True)
    temp = path.with_suffix(".partial")
    joblib.dump(model, temp, compress=3)
    temp.replace(path)


def train(directory=HOME, seed=204, attempts=100000, extra=True):
    started = time.perf_counter()
    directory.mkdir(exist_ok=True, parents=True)
    data, counts = generate(seed, attempts)
    print("Generated", counts, flush=True)
    # Bank-local explorer receives request-time data only. Omit outcomes, labels and intent.
    for bank in BANKS:
        snap = [r for r in data[bank]["T"] if r[2] >= 76]
        np.savez_compressed(
            directory / f"bank-{bank}.npz",
            payment=np.asarray([r[0] for r in snap], dtype=np.float32),
            account=np.asarray([r[10] for r in snap], dtype=np.float32),
            facts=np.array([[r[4], r[14], r[5], r[7], r[8], r[13]] for r in snap], dtype=np.int64),
        )
    report = {
        "generator": counts,
        "models": {},
        "tests": {},
        "features": FEATURE_VERSION,
        "policy": POLICY_VERSION,
        "labels": LABEL_VERSION,
        "fitDays": [40, 50],
        "calibration": [51, 60],
        "validation": [61, 75],
        "test": [76, 90],
    }
    with threadpool_limits(limits=2):
        frozen = {}
        for v, cutoff in [("v1", 40), ("v2", 50)]:
            frozen[v], report["models"][v] = train_version(data, cutoff, seed)
            print("Trained", v, flush=True)
        val = (
            lambda v: sum(
                task["validationAP"] for bank in report["models"][v].values() for task in bank.values()
            )
            / 6
        )
        report["selected"] = "v2" if val("v2") > val("v1") else "v1"
        for v, models in frozen.items():
            save(models, directory / (v + ".joblib"))
            report["tests"][v] = evaluate(models, data)
        if extra:
            del data
            alternate, scenario = generate(seed + 1, attempts, challenge=False)
            report["lowerPrevalence"] = {
                "generator": scenario,
                "tests": evaluate(frozen[report["selected"]], alternate),
            }
    report["seconds"] = round(time.perf_counter() - started, 2)
    tmp = directory / "results.tmp"
    tmp.write_text(json.dumps(report, indent=2, allow_nan=False))
    tmp.replace(directory / "results.json")
    print("Frozen report", report["selected"], report["seconds"], "seconds", flush=True)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=204)
    parser.add_argument("--attempts", type=int, default=100000)
    parser.add_argument("--quick", action="store_true", help="Skip the second, lower-prevalence replay")
    args = parser.parse_args()
    train(seed=args.seed, attempts=args.attempts, extra=not args.quick)
