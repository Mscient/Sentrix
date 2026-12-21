"""Self-hosted demonstration service. Start it with python -m sentrix."""

from contextlib import asynccontextmanager
from collections import defaultdict, deque
from hashlib import sha256
import os
from pathlib import Path
import secrets

from fastapi import FastAPI, Request, Response, HTTPException
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from psycopg.types.json import Jsonb

from .runtime import (
    new_run,
    history,
    annotate,
    submit,
    withdraw,
    review,
    check,
    reason,
    read_decision,
    eligible,
)
from .storage import install, connect, scope, workspace, save_state, record
from .views import project
from .explorer import explore
from .worker import Models, millis
from .risk import signal
from .storage import insert_signal

PUBLIC = Path(__file__).resolve().parent.parent / "public"
TARGETS = ("customer", "bankA", "bankB", "bankC", "cfis")
COOKIE = "sentrix_session"
fails = defaultdict(deque)


def digest(s):
    return sha256(s.encode()).hexdigest()


def initialise(db, models, number, active, previous, kind="timely", start=False, options=None):
    s = new_run(number, kind, active, options)
    s.update(active=active, previous=previous)
    if not start:
        history(db, s, True)
        annotate(db, s, models.load(active), s["clock"])
    return s


@asynccontextmanager
async def life(app):
    key = os.getenv("SENTRIX_PRESENTER_KEY", "")
    if len(key) < 16:
        raise RuntimeError("Set SENTRIX_PRESENTER_KEY to a private value of at least 16 characters.")
    install()
    models = Models()
    app.state.models = models
    with connect() as db:
        db.execute("SELECT pg_advisory_xact_lock(234180)")
        row = workspace(db)
        if not row:
            active = models.report["selected"]
            s = initialise(db, models, 1, active, "v1" if active == "v2" else "v2")
            s["roomId"] = secrets.token_hex(10)
            save_state(db, s, 1)
        else:
            models.load(row["state"]["model"])
    models.start()
    try:
        yield
    finally:
        models.shutdown.set()
        models.thread.join(90)


app = FastAPI(lifespan=life, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def headers(req: Request, call_next):
    if req.method == "POST" and (
        req.headers.get("x-guard-request") != "workspace"
        or not req.headers.get("content-type", "").startswith("application/json")
        or req.headers.get("sec-fetch-site") == "cross-site"
    ):
        return JSONResponse({"error": "Use the Sentrix dashboard."}, status_code=403)
    if req.method == "POST" and len(await req.body()) > 4096:
        return JSONResponse({"error": "Request too large."}, status_code=413)
    r = await call_next(req)
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["Referrer-Policy"] = "no-referrer"
    r.headers["X-Frame-Options"] = "DENY"
    if req.url.path.startswith("/api"):
        r.headers["Cache-Control"] = "private, no-store"
    return r


@app.exception_handler(HTTPException)
async def reject(request, e):
    body = {"error": e.detail}
    if e.status_code == 401:
        body.update(localAuth=True, login="/")
    return JSONResponse(body, status_code=e.status_code)


@app.get("/", response_class=HTMLResponse)
def page():
    return """<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Sentrix · UPI Guard</title>
    <link rel="icon" href="/assets/guard.svg"><link rel="stylesheet" href="/first/style.css">
    <link rel="stylesheet" href="/desk.css"><link rel="stylesheet" href="/models.css"></head>
    <body><div id="app"></div><dialog id="sheet"></dialog><div id="toast" role="status"></div>
    <script type="module" src="/boot.js"></script></body></html>"""


@app.get("/api/health")
def health():
    with connect() as db:
        db.execute("SELECT 1")
    return {"ready": True, "models": 2, "banks": 3}


def session(q, res, host, now):
    token = secrets.token_urlsafe(32)
    actor = ("Presenter " if host else "Guest ") + secrets.token_hex(4)
    until = now + (24 if host else 2) * 3600000
    q.execute("INSERT INTO auth VALUES(%s,%s,%s,%s)", (digest(token), actor, host, until))
    res.set_cookie(
        COOKIE,
        token,
        max_age=(until - now) // 1000,
        httponly=True,
        samesite="lax",
        secure=os.getenv("SENTRIX_HTTPS") == "1",
    )
    return dict(actor=actor, host=host, expires=until)


@app.post("/api/session")
def sign_in(req: Request, res: Response, body: dict):
    ip = req.client.host
    now = millis()
    queue = fails[ip]
    while queue and queue[0] < now - 60000:
        queue.popleft()
    check(len(queue) < 8, "Too many attempts. Retry in a minute.", 429)
    value = body.get("password")
    if not isinstance(value, str) or not secrets.compare_digest(
        digest(value), digest(os.environ["SENTRIX_PRESENTER_KEY"])
    ):
        queue.append(now)
        raise HTTPException(403, "Invalid presenter key.")
    with connect() as db, scope(db, "control") as q:
        session(q, res, True, now)
    return {"ok": True}


@app.post("/api/logout")
def logout(req: Request, res: Response):
    with connect() as db, scope(db, "control") as q:
        q.execute("DELETE FROM auth WHERE token=%s", (digest(req.cookies.get(COOKIE, "")),))
    res.delete_cookie(COOKIE)
    return {"ok": True}


def identity(db, req, res, body, now):
    with scope(db, "control") as q:
        user = q.execute(
            "SELECT * FROM auth WHERE token=%s AND expires>%s",
            (digest(req.cookies.get(COOKIE, "")), now),
        ).fetchone()
        if "key" not in body:
            check(user and user["host"], "Sign in to access the presenter workspace.", 401)
            return user, "host"
        k = body["key"]
        check(isinstance(k, str) and len(k) == 32, "Invalid invitation.")
        seat = q.execute(
            "SELECT * FROM seats WHERE digest=%s AND deadline>%s FOR UPDATE", (digest(k), now)
        ).fetchone()
        check(seat, "This invitation expired or was revoked.")
        if not seat["actor"]:
            check(body.get("op") == "read", "Open this screen before using it.")
            user = user or session(q, res, False, now)
            seat["deadline"] = min(user["expires"], now + 7200000)
            q.execute(
                "UPDATE seats SET actor=%s,deadline=%s WHERE role=%s",
                (user["actor"], seat["deadline"], seat["role"]),
            )
        else:
            check(user and user["actor"] == seat["actor"], "This invitation is already assigned.")
        q.execute("UPDATE seats SET seen=%s WHERE role=%s", (now, seat["role"]))
        user["expires"] = seat["deadline"]
        return user, seat["role"]


def management(db, body, op, actor, version, now):
    record(db, actor, "host", op + " " + str(body.get("target", ""))[:24], version, now)
    with scope(db, "control") as q:
        if op == "grants":
            return {
                "seats": q.execute(
                    """SELECT role,actor IS NOT NULL AS claimed,seen,deadline AS until
                              FROM seats WHERE deadline>%s""",
                    (now,),
                ).fetchall()
            }
        if op == "audit":
            return {"rows": q.execute("SELECT * FROM audit ORDER BY id DESC LIMIT 80").fetchall()}
        role = body.get("target")
        check(role in TARGETS, "Unknown participant.", 400)
        q.execute("DELETE FROM seats WHERE role=%s", (role,))
        if op == "invite":
            k = secrets.token_hex(16)
            q.execute("INSERT INTO seats VALUES(%s,%s,NULL,%s,0)", (role, digest(k), now + 600000))
            return {"invite": k}
        return {"revoked": True}


def mutate(db, s, op, body, actor, role, now, models, version):
    host = role == "host"
    if op in ["start", "reset", "configure", "follow"]:
        check(host)
        old = s
        kind = body.get("kind", s["kind"])
        options = body if op == "configure" else None
        if op in ("start", "reset") and body.get("repeatInputs") is True and kind == s["kind"]:
            options = {k: s[k] for k in ("amount", "device", "location", "mode", "burst")}
        if op == "follow":
            kind = "timely"
            options = {"mode": 1}
        s = initialise(
            db, models, s["number"] + 1, s["active"], s["previous"], kind, op == "start", options
        )
        if op == "follow":
            # Carry forward only a live reviewed match for the same token. Preserve original TTL.
            with scope(db, "cfis") as q:
                rows = q.execute(
                    """SELECT data FROM registry WHERE run=%s""", (old["number"],)
                ).fetchall()
            for row in rows:
                r = row["data"]
                if (
                    r["target"] == "X"
                    and r["category"] in ("Attempted scam", "Mule interval")
                    and r["expires"] > now
                ):
                    issued = r["expires"] - now - 60000
                    msg = signal("X", issued, "A", r["id"], r["version"], "Reviewed")
                    msg["deadline"] = r["expires"]
                    insert_signal(db, "A", s["number"], msg)
                    with scope(db, "cfis") as q:
                        q.execute(
                            "INSERT INTO registry VALUES(%s,%s,%s,%s)",
                            (s["number"], r["id"], r["version"], Jsonb(r)),
                        )
    elif op in ["next", "finish"]:
        check(host)
        history(db, s, op == "finish")
        if s["phase"] == "ready":
            annotate(db, s, models.load(s["model"]), s["clock"])
    elif op in ["pay", "send", "refund", "cancel"]:
        check(host or role == "customer")
        submit(db, s, op, models.load(s["model"]))
        d = read_decision(db, s, s["owner"], s["ref"])
        s.update(outcome=d["status"], mismatch=d["reply"] == "Receive a refund")
    elif op == "report":
        check(host or role == "customer")
        check(
            s["phase"] == "done"
            and s["kind"] != "merchant"
            and not s["reported"]
            and s["outcome"] != "Cancelled",
            "No eligible payment.",
            409,
        )
        s["reported"] = True
    elif op == "withdraw":
        check(host or role == "cfis")
        withdraw(db, s, body, actor)
        s["withdrawTime"] = now
    elif op in ["review", "accountReview"]:
        review(db, s, body, actor, role, now, "T" if op == "review" else "M")
    elif op == "refer":
        check(host or role == "bankA")
        d = read_decision(db, s, "A", "P-204")
        check(d and eligible(d, s) and s["mode"] and not s["transfer"], "No eligible referral.", 409)
        check(
            body.get("reason") in ("Customer dispute", "Late shared warning", "Suspicious payment to X")
        )
        s["transfer"] = dict(reason=body["reason"], status="Requested")
    elif op == "ack":
        check(host or role == "bankB")
        check(s["transfer"] and s["transfer"]["status"] == "Requested", "No open referral.", 409)
        s["transfer"]["status"] = "Under review"
    elif op == "retrain":
        check(host)
        check(models.examples(db, now), "Close a payment or account review before retraining.", 409)
        with scope(db, "control") as q:
            check(
                not q.execute("SELECT 1 FROM jobs WHERE status IN ('pending','running')").fetchone(),
                "A training job is already running.",
                409,
            )
            q.execute("INSERT INTO jobs(status,actor,created) VALUES('pending',%s,%s)", (actor, now))
    elif op == "release":
        check(host)
        target = body.get("to")
        with scope(db, "control") as q:
            releases = {r["name"]: r["metadata"] for r in q.execute("SELECT * FROM releases")}
        check(
            isinstance(target, str) and target in releases and target != s["active"],
            "Invalid bundle.",
            400,
        )
        if target.startswith("candidate-") and target != s["previous"]:
            check(
                releases[target]["validationAP"] >= releases[s["active"]]["validationAP"],
                "Candidate failed validation. Keep the active release.",
                409,
            )
        models.load(target)
        record(
            db,
            actor,
            role,
            "Release " + s["active"] + " → " + target + " · " + reason(body),
            version + 1,
            now,
        )
        s.update(active=target, previous=s["active"])
    else:
        raise HTTPException(400, "Unknown operation.")
    return s


@app.post("/api/workspace")
def workspace_api(req: Request, res: Response, body: dict):
    now = millis()
    op = body.get("op", "read")
    models = req.app.state.models
    with connect() as db:
        user, role = identity(db, req, res, body, now)
        actor = user["actor"]
        row = workspace(db)
        s, version = row["state"], row["version"]
        if op in ("grants", "invite", "revoke", "audit"):
            check(role == "host")
            return management(db, body, op, actor, version, now)
        if op == "explore":
            bank = body.get("bank")
            check(bank in ("A", "B", "C") and role in ("host", "bank" + bank))
            record(db, actor, role, "Explore " + bank, version, now)
            return explore(
                models.load(s["model"]), s["model"], bank, body.get("mode", 3), body.get("page", 0)
            )
        room = "local-" + str(s["roomId"])
        if op == "read" and body.get("version") == version and body.get("room") == room:
            return {"unchanged": True}
        if op != "read":
            check(
                type(body.get("version")) == int
                and body.get("version") == version
                and body.get("room") == room,
                "A different screen changed this session. Refresh and retry.",
                409,
            )
            session_id = s["roomId"]
            s = mutate(db, s, op, body, actor, role, now, models, version)
            s["roomId"] = session_id
            version += 1
            save_state(db, s, version)
        record(
            db,
            actor,
            role,
            op if op != "read" else "Read " + str(body.get("view", ""))[:30],
            version,
            now,
        )
        return dict(
            room=room,
            role=role,
            version=version,
            user=dict(name=actor, actor=actor),
            expires=user["expires"],
            logout="/",
            native=True,
            values=project(db, s, role, models.report),
        )


app.mount("/", StaticFiles(directory=PUBLIC), name="static")
