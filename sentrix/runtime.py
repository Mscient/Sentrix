"""Payment simulator. It owns posting. Banks retain their scores and feature snapshots."""

import datetime as dt
import time
from statistics import median

from fastapi import HTTPException
from psycopg.types.json import Jsonb

from .storage import scope, posted, drain, insert_signal
from .risk import DAY, Graph, Profile, Cache, signal, decide, band
from .learning import infer, POLICY_VERSION, FEATURE_VERSION

BASE = 36000000
HISTORY = [
    ("P1", "X", "C", "B", 5000),
    ("P2", "X", "A", "B", 5000),
    ("P3", "X", "C", "B", 5000),
    ("P4", "X", "A", "B", 5000),
    ("P5", "Z", "B", "A", 4000),
    ("P6", "Z", "B", "A", 4000),
    ("P7", "Z", "B", "A", 4000),
    ("X", "Y", "B", "C", 19600),
    ("Z", "Y", "A", "C", 11400),
]
FINDINGS = ["Confirm attempted scam", "Clear alert", "Leave unresolved"]
M_FINDINGS = ["Confirm mule interval", "Clear account interval", "Leave unresolved"]


def check(condition, message="Outside your assigned role.", status=403):
    if not condition:
        raise HTTPException(status, message)


def reason(body):
    value = body.get("reason")
    check(
        isinstance(value, str) and 3 <= len(value.strip()) <= 800,
        "Enter a reason of 3–800 characters.",
        400,
    )
    return value.strip()


def log(s, t, phase, message):
    s["clock"] = t
    s["logs"].insert(0, dict(t=t, phase=phase, description=message))


def new_run(number, kind, version, options=None):
    check(kind in ["timely", "late", "offline", "merchant"], "Unknown scenario.", 400)
    merchant = kind == "merchant"
    o = options or {}
    amount = o.get("amount", 19600 if merchant else 5000)
    mode = o.get("mode", 0 if kind == "offline" else 3)
    check(
        type(amount) == int and 1 <= amount <= 100000, "Choose a whole amount from ₹1 to ₹1,00,000.", 400
    )
    check(type(mode) == int and mode in range(4), "Invalid policy.", 400)
    check(
        o.get("device", 0) in [-1, 0, 1]
        and o.get("location", 0) in [-1, 0, 1]
        and o.get("burst", 0) in [0, 3, 6],
        "Invalid device or velocity.",
        400,
    )
    if kind == "offline":
        mode = 0
    s = dict(
        number=number,
        kind=kind,
        owner="B" if merchant else "A",
        ref="C-204" if merchant else "P-204",
        amount=amount,
        mode=mode,
        device=int(o.get("device", 0)),
        location=int(o.get("location", 0)),
        burst=int(o.get("burst", 0)),
        phase="fund",
        cursor=0,
        model=version,
        logs=[],
        clock=-15000,
        posted=False,
        reported=False,
        withdrawn=False,
        transfer=None,
        comparison=None,
    )
    log(s, -15000, "fund", "Replay started with model " + version + ".")
    return s


def history(db, s, finish):
    check(s["phase"] == "fund", "No remaining history.", 409)
    data = HISTORY[:4] if s["kind"] == "merchant" else HISTORY
    while s["cursor"] < len(data):
        i = s["cursor"]
        x, y, a, b, amt = data[i]
        t = -13000 + 1000 * i
        posted(db, s["number"], "H-" + str(i + 1), t, amt * 100, x, y, a, b, online=s["mode"] >= 2)
        s["cursor"] += 1
        log(s, t, "fund", f"Posted ₹{amt:,} from {x} to {y}.")
        if not finish:
            break
    drain(db, s["number"])
    if s["cursor"] == len(data):
        link = None
        if s["mode"] >= 2:
            g = Graph()
            with scope(db, "cfis") as q:
                for row in q.execute("SELECT * FROM edges WHERE run=%s ORDER BY at_ms", (s["number"],)):
                    link = (
                        g.post(
                            row["ref"],
                            row["at_ms"],
                            row["sender"],
                            row["recipient"],
                            row["amount"],
                            row["source"],
                        )
                        or link
                    )
                if link:
                    link.update(version=12, issued=-1000, expires=59000, status="Provisional")
                    for row in link["ratios"]:
                        row["income"] //= 100
                        row["amount"] //= 100
                    q.execute("INSERT INTO patterns VALUES(%s,%s)", (s["number"], Jsonb(link)))
        if link and s["kind"] != "late":
            deliver(db, s, -1000)
        s["phase"] = "ready"
        log(s, -1000, "ready", "G-42 issued from posted transfers." if link else "Local checks ready.")


def deliver(db, s, now, withdraw=False):
    for bank, token in [("A", "X"), ("A", "Z"), ("B", "X"), ("C", "Y")]:
        msg = signal(
            token,
            -1000,
            bank,
            version=13 if withdraw else 12,
            status="Withdrawn" if withdraw else "Provisional",
        )
        if Cache(bank).put(msg, now):
            insert_signal(db, bank, s["number"], msg)


def withdraw(db, s, body, actor):
    check(
        s["phase"] in ["ready", "done"] and not s["withdrawn"] and s["clock"] < 59000,
        "No active pattern to withdraw at this step.",
        409,
    )
    with scope(db, "cfis") as q:
        item = q.execute("SELECT payload FROM patterns WHERE run=%s", (s["number"],)).fetchone()
        check(item, "No pattern.", 409)
        link = item["payload"]
        link.update(status="Withdrawn", version=13, correction=reason(body), actor=actor)
        q.execute("UPDATE patterns SET payload=%s WHERE run=%s", (Jsonb(link), s["number"]))
    deliver(db, s, s["clock"], True)
    s["withdrawn"] = True
    log(s, s["clock"], "correction", "G-42 withdrawn at v13. Prior decisions preserved.")


def local_profile(db, s, bank, account, t):
    merchant = s["kind"] == "merchant" and account == "X"
    p = Profile(merchant)
    if merchant or account == "P8":
        # Synthetic baseline precedes the replay by at least a day.
        for day in range(18, 0, -1):
            p.posted(
                BASE - day * DAY, "Y" if merchant else "Shop", 1960000 if merchant else 175000, False
            )
    with scope(db, bank) as q:
        for row in q.execute(
            """SELECT * FROM ledger WHERE run=%s AND client=%s AND at_ms<=%s
                       ORDER BY at_ms,ref""",
            (s["number"], account, t),
        ):
            when = BASE + row["at_ms"]
            if row["direction"] == "Debit":
                p.attempt(when, row["ref"], row["amount"])
                if row["action"] != "Verify":
                    del p.pending[row["ref"]]
            if row["action"] == "Posted":
                p.posted(when, row["peer"], row["amount"], row["direction"] == "Credit")
    return p


def annotate(db, s, models, t):
    # Each bank snapshots only its own posted accounts.
    for bank in "ABC":
        with scope(db, bank) as q:
            tokens = [
                x["client"]
                for x in q.execute(
                    """SELECT DISTINCT client FROM ledger
                    WHERE run=%s AND action='Posted' ORDER BY client""",
                    (s["number"],),
                )
            ]
        if not tokens:
            continue
        raw = [local_profile(db, s, bank, p, t).account(BASE + t) for p in tokens]
        preds = infer(models[bank]["M"], raw, True)
        with scope(db, bank) as q:
            for token, features, pred in zip(tokens, raw, preds):
                snap = dict(token=token, features=features, prediction=pred, model=s["model"], at=t)
                q.execute(
                    """INSERT INTO profiles VALUES(%s,%s,%s)
                    ON CONFLICT(run,token) DO UPDATE SET snapshot=EXCLUDED.snapshot""",
                    (s["number"], token, Jsonb(snap)),
                )


def read_decision(db, s, bank, ref):
    with scope(db, bank) as q:
        r = q.execute(
            "SELECT evidence FROM decisions WHERE run=%s AND ref=%s ORDER BY revision DESC LIMIT 1",
            (s["number"], ref),
        ).fetchone()
    return r["evidence"] if r else None


def save_decision(db, s, d):
    with scope(db, d["bank"]) as q:
        q.execute(
            "INSERT INTO decisions VALUES(%s,%s,%s,%s)",
            (s["number"], d["case"], d["revision"], Jsonb(d)),
        )


def score(db, s, models, onward=False):
    started = time.perf_counter()
    merchant = s["kind"] == "merchant"
    bank = "B" if onward else s["owner"]
    src, peer = ("X", "Y") if onward or merchant else ("P8", "X")
    amount = (4900 if onward else s["amount"]) * 100
    t = 60000 if onward else 0
    p = local_profile(db, s, bank, src, t)
    if not onward:
        for n in range(s["burst"]):
            p.attempt(BASE - 50000 + n * 3000, "pending-" + str(n), amount)
    features = p.features(
        BASE + t,
        amount,
        peer,
        0 if onward else s["device"],
        0 if onward else s["location"],
        False,
        1 if merchant else 0,
        2,
    )
    pay = infer(models[bank]["T"], [features], True)[0]
    account = infer(models[bank]["M"], [p.account(BASE + t)], True)[0]
    cache = Cache(bank)
    with scope(db, bank) as q:
        for row in q.execute(
            "SELECT message FROM signals WHERE run=%s AND target=%s", (s["number"], peer)
        ):
            if row["message"].get("deadline", float("inf")) > time.time() * 1000:
                cache.put(row["message"], t)
    valid = cache.lookup(peer, t) if s["mode"] else []
    link = next((m for m in valid if m["status"] == "Provisional" and s["mode"] >= 2), None)
    reviewed = any(m["status"] == "Reviewed" for m in valid)
    unusual = p.unusual(BASE + t, amount)
    result = decide(pay["score"], account["score"], unusual, s["mode"], reviewed, bool(link))
    ref = "P-205" if onward else s["ref"]
    return dict(
        **result,
        case=ref,
        bank=bank,
        account=src,
        peer=peer,
        amount=amount // 100,
        score=pay["score"],
        paymentModel=pay,
        accountModel=account,
        model=s["model"],
        featuresRaw=features,
        accountRaw=p.account(BASE + t),
        unusual=unusual,
        reviewed=reviewed,
        at=t,
        policy=POLICY_VERSION,
        featureVersion=FEATURE_VERSION,
        merchant=merchant,
        median=int(median([row[2] for row in p.out]) / 100) if p.out else None,
        signal=(
            dict(id=link["id"], rev=link["version"], age=t - link["issued"], expires=link["expires"])
            if link
            else None
        ),
        coverage="offline" if not s["mode"] else "match" if link else "none",
        resolved=True,
        features=[[v["name"], v["effect"]] for v in pay["contributions"][:3]],
        status=None,
        debit=0,
        latency=round((time.perf_counter() - started) * 1000, 3),
    )


def submit(db, s, op, models):
    if op == "pay":
        check(s["phase"] == "ready", "This payment already started.", 409)
        d = score(db, s, models)
        log(s, 0, "score", f"Local T = {d['score']} on {s['model']}. " + " · ".join(d["reasons"]))
        if d["prompt"]:
            s["phase"] = "ask"
            save_decision(db, s, d)
            log(s, 0, "ask", "Purpose requested before authorisation.")
            return
    else:
        check(s["phase"] == "ask" and op in ["refund", "send", "cancel"], "No open purpose check.", 409)
        d = read_decision(db, s, s["owner"], s["ref"])
        if op == "cancel":
            d.update(revision=2, action="Cancelled", prompt=False, final=None)
        else:
            d.update(
                decide(
                    d["score"],
                    d["accountModel"]["score"],
                    d["unusual"],
                    s["mode"],
                    d["reviewed"],
                    bool(d["signal"]),
                    reply="Receive a refund" if op == "refund" else "Send money",
                )
            )
    if d["action"] == "Verify" and op == "send":
        # No simulated authentication is inferred from an intent answer.
        d["reasons"].append("Awaiting independent verification")
    finish(db, s, d)
    local = decide(d["score"], d["accountModel"]["score"], d["unusual"], mode=0)["action"]
    s.update(
        phase="done",
        posted=d["status"] == "Posted",
        comparison=dict(
            local="Posted" if local == "Continue" else local,
            guard=d["status"],
            debit=d["debit"],
            credit=d["debit"],
        ),
    )
    if s["posted"]:
        annotate(db, s, models, 2000)
    if s["kind"] == "late" and s["posted"]:
        if s["mode"] >= 2 and not s["withdrawn"]:
            deliver(db, s, 4000)
            s["lateReview"] = True
            log(s, 4000, "review", "Late signal arrived after posting. Review opened.")
        onward = score(db, s, models, True)
        finish(db, s, onward)
        if onward["status"] == "Posted":
            annotate(db, s, models, 60000)


def finish(db, s, d):
    status = "Posted" if d["action"] == "Continue" else d["action"]
    now = 60000 if d["case"] == "P-205" else 2000
    d.update(status=status, debit=d["amount"] if status == "Posted" else 0)
    save_decision(db, s, d)
    if status != "Cancelled":
        posted(
            db,
            s["number"],
            d["case"],
            now,
            d["amount"] * 100,
            d["account"],
            d["peer"],
            d["bank"],
            "C" if d["peer"] == "Y" else "B",
            status,
            d["revision"],
            s["mode"] >= 2,
        )
    log(s, now, "result", d["case"] + " · " + status + " · " + " / ".join(d["reasons"]))


def iso(ms):
    return dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc).isoformat()


def review(db, s, body, actor, role, now, task="T"):
    bank = body.get("bank")
    check(bank in ("A", "B", "C") and role in ("host", "bank" + bank))
    check(s["phase"] == "done", "Finish the current request first.", 409)
    if task == "M":
        check(bank == "B" and s["kind"] != "merchant")
        ref = "X"
        with scope(db, bank) as q:
            snap = q.execute(
                "SELECT snapshot FROM profiles WHERE run=%s AND token='X'", (s["number"],)
            ).fetchone()
        check(snap and snap["snapshot"]["prediction"]["score"] >= 80, "No open account concern.", 409)
        features = snap["snapshot"]["features"]
        target = "X"
    else:
        item = body.get("id")
        check((bank, item) in [("A", "A-017"), ("B", "B-008")])
        ref = "P-204" if bank == "A" else "P-205"
        d = read_decision(db, s, bank, ref)
        check(d and eligible(d, s), "No eligible payment.", 409)
        features = d["featuresRaw"]
        target = d["peer"]
    finding = body.get("finding")
    choices = M_FINDINGS if task == "M" else FINDINGS
    check(finding in choices, "Select a valid finding.", 400)
    label = [1, 0, None][choices.index(finding)]
    with scope(db, bank) as q:
        rev = (
            q.execute(
                "SELECT count(*) AS n FROM labels WHERE run=%s AND ref=%s AND task=%s",
                (s["number"], ref, task),
            ).fetchone()["n"]
            + 1
        )
        q.execute(
            "INSERT INTO labels VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
            (s["number"], ref, task, rev, finding, label, reason(body), actor, now, Jsonb(features)),
        )
    if s["mode"] >= 1:
        evidence = f"R-{s['number']}-{bank}-{task}"
        report = dict(
            id=evidence,
            source="Bank " + bank,
            target=target,
            scope="Payment" if task == "T" else "Account interval",
            category=(
                "Suspended"
                if label is None
                else "Cleared" if not label else "Attempted scam" if task == "T" else "Mule interval"
            ),
            version=rev,
            reviewed=iso(now),
            expires=now + 60000,
        )
        with scope(db, "cfis") as q:
            if (
                label is not None
                or q.execute(
                    "SELECT 1 FROM registry WHERE run=%s AND evidence=%s", (s["number"], evidence)
                ).fetchone()
            ):
                q.execute(
                    """INSERT INTO registry VALUES(%s,%s,%s,%s)
                    ON CONFLICT(run,evidence) DO UPDATE SET revision=EXCLUDED.revision,data=EXCLUDED.data""",
                    (s["number"], evidence, rev, Jsonb(report)),
                )


def eligible(d, s):
    return d["status"] in ("Stopped", "Verify") or (
        d["status"] == "Posted" and d["case"] == "P-204" and (s.get("lateReview") or s["reported"])
    )
