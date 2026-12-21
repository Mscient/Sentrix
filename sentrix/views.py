"""Views project the minimum participant data before serialisation."""

from .storage import scope
from .runtime import iso, read_decision, eligible


def customer(s):
    view = {"Posted": "posted", "Verify": "hold", "Cancelled": "cancel", "Stopped": "stop"}
    return dict(
        view=view.get(s.get("outcome"), "wait" if s["phase"] == "fund" else s["phase"]),
        case=s["ref"],
        amount=s["amount"],
        merchant=s["kind"] == "merchant",
        posted=s["posted"],
        reported=s["reported"],
        complete=s["phase"] == "done",
        mismatch=s.get("mismatch", False),
    )


def cfis(db, s):
    n = s["number"]
    with scope(db, "cfis") as q:
        edges = [
            dict(
                ref="E-" + str(index + 1),
                time=r["at_ms"],
                amount=r["amount"] // 100,
                source="ABC".index(r["source"]),
                target="ABC".index(r["target"]),
                **{"from": r["sender"], "to": r["recipient"]},
            )
            for index, r in enumerate(
                q.execute("SELECT * FROM edges WHERE run=%s ORDER BY at_ms,ref", (n,))
            )
        ]
        row = q.execute("SELECT payload FROM patterns WHERE run=%s", (n,)).fetchone()
        registry = [r["data"] for r in q.execute("SELECT data FROM registry WHERE run=%s", (n,))]
    link = row["payload"] if row else None
    changes = []
    if link and link["status"] == "Withdrawn":
        changes = [dict(version=13, time=iso(s["withdrawTime"]))]
    elif link and s["clock"] >= link["expires"]:
        link["status"] = "Expired"
    return dict(
        edges=edges,
        link=link,
        registry=registry,
        corrections=changes,
        online=s["mode"] >= 2,
        mode=s["mode"],
    )


def bank_view(db, s, bank):
    n = s["number"]
    local = []
    reviews = {}
    m_reviews = []
    accounts = []
    with scope(db, bank) as q:
        for row in q.execute("SELECT * FROM ledger WHERE run=%s ORDER BY at_ms,ref", (n,)):
            local.append(
                dict(
                    ref=row["ref"],
                    at=row["at_ms"],
                    amount=row["amount"] // 100,
                    client=row["client"],
                    action=row["action"],
                    direction=row["direction"],
                    counterparty="Bank " + row["other_bank"],
                )
            )
        for row in q.execute("SELECT * FROM labels WHERE run=%s ORDER BY version DESC", (n,)):
            e = dict(
                version=row["version"],
                time=iso(row["stamp"]),
                finding=row["finding"],
                actor=row["actor"],
                reason=row["reason"],
            )
            if row["task"] == "M":
                m_reviews.append(e)
            else:
                key = "A-017" if bank == "A" else "B-008"
                if key in reviews:
                    reviews[key]["past"].append(e)
                else:
                    reviews[key] = dict(**e, past=[])
        for r in q.execute("SELECT snapshot FROM profiles WHERE run=%s ORDER BY token", (n,)):
            a = r["snapshot"]
            accounts.append(
                dict(
                    token=a["token"],
                    score=a["prediction"]["score"],
                    at=a["at"],
                    prediction=a["prediction"],
                    merchant=bool(a["features"][9]),
                )
            )
        subject = {"A": "Z", "B": "X", "C": "Y"}[bank]
        found = q.execute(
            "SELECT message FROM signals WHERE run=%s AND target=%s", (n, subject)
        ).fetchone()
        signal = None
        if (
            found
            and found["message"]["status"] == "Provisional"
            and found["message"]["expires"] > s["clock"]
        ):
            signal = dict(
                target=subject, reason="Common destination" if bank == "C" else "Rapid forwarding"
            )
    out = dict(
        code=bank,
        local=local,
        queue=[],
        indicator=signal,
        reviews=reviews,
        accounts=accounts,
        mReviews=m_reviews,
        canReviewAccount=bank == "B" and s["phase"] == "done" and s["kind"] != "merchant",
    )
    if s["transfer"] and bank in ("A", "B"):
        out["transfer"] = dict(status=s["transfer"]["status"])
        if bank == "B":
            out["transfer"]["reason"] = s["transfer"]["reason"]
    primary = bank == s["owner"]
    d = read_decision(db, s, bank, s["ref"] if primary else "P-205")
    if primary:
        out["decision"] = dict(d or {})
        out["decision"].update(
            case=s["ref"],
            amount=s["amount"],
            merchant=s["kind"] == "merchant",
            view=customer(s)["view"],
            resolved=s["phase"] != "fund",
            reported=s["reported"],
            lateReview=s.get("lateReview", False),
        )
        out["decision"].setdefault("revision", 1)
    elif d:
        out["onward"] = dict(
            ref=d["case"],
            status=d["status"],
            amount=d["amount"],
            m=d["accountModel"]["score"],
            t=d["score"],
            evidence=d,
        )
    if d and eligible(d, s) and not d["merchant"]:
        out["queue"].append(
            dict(
                id="A-017" if primary else "B-008",
                payment=d["case"],
                bank="Bank " + bank,
                amount=f"{d['amount']:,}",
                age=1 if d["signal"] else 0,
                to="X at Bank B" if primary else "Y at Bank C",
                score=d["score"],
                risk=d["final"],
                outcome=d["status"],
                reason=(
                    "Customer report"
                    if primary and s["reported"]
                    else "Late indicator" if primary and s.get("lateReview") else d["reasons"][-1]
                ),
                detail=" · ".join(d["reasons"]),
                live=True,
            )
        )
    return out


def project(db, s, role, report):
    out = {}
    if role in ("host", "customer"):
        out["customer"] = customer(s)
    if role in ("host", "cfis"):
        out["cfis"] = cfis(db, s)
    if role == "host" or role.startswith("bank"):
        out["banks"] = {
            code: bank_view(db, s, code) for code in "ABC" if role in ("host", "bank" + code)
        }
    if role == "host":
        control = {
            k: s[k]
            for k in [
                "number",
                "kind",
                "mode",
                "owner",
                "ref",
                "clock",
                "comparison",
                "phase",
                "logs",
                "amount",
                "device",
                "location",
                "burst",
                "model",
                "active",
                "previous",
            ]
        }
        with scope(db, "control") as q:
            job = q.execute("SELECT * FROM jobs ORDER BY id DESC LIMIT 1").fetchone()
            releases = [r["metadata"] for r in q.execute("SELECT metadata FROM releases ORDER BY name")]
            rollbacks = q.execute(
                "SELECT verb,actor,stamp FROM audit WHERE verb LIKE 'Release %%' ORDER BY id DESC LIMIT 10"
            ).fetchall()
        control.update(
            auto=s["phase"] == "fund", report=report, job=job, releases=releases, rollbacks=rollbacks
        )
        out["control"] = control
    return out
