"""Private ML service. Express supplies bank-local point-in-time features."""
import hmac
import io
import json
import os
import secrets
from contextlib import asynccontextmanager
from functools import lru_cache
from typing import Literal
import numpy as np
import joblib
from fastapi import FastAPI, Header, HTTPException, Depends
from pydantic import BaseModel, Field
from threadpoolctl import threadpool_limits
from .learning import HOME, train, infer, train_version, generate, save

Bank = Literal["A", "B", "C"]
secret = os.environ["ML_KEY"]
if len(secret) < 32:
    raise RuntimeError("Set a private ML_KEY of at least 32 characters")

# The image contains immutable v1/v2. A new container must also be able to
# load the release chosen in Postgres after a previous instance shuts down.
artifacts = None
if os.environ.get("SENTRIX_HOSTED") == "1" or os.environ.get("REDIS_URL"):
    from redis import Redis

    artifacts = Redis.from_url(os.environ["REDIS_URL"], socket_connect_timeout=5, socket_timeout=8)


def artifact_key(name):
    return f"sentrix:models:{name}"


def signature(name, payload):
    return hmac.digest(secret.encode(), artifact_key(name).encode() + b"\0" + payload, "sha256")


def save_candidate(name, fitted):
    if artifacts is None:
        save(fitted, HOME / (name + ".joblib"))
    else:
        buf = io.BytesIO()
        joblib.dump(fitted, buf, compress=3)
        payload = buf.getvalue()
        artifacts.set(artifact_key(name), signature(name, payload) + payload)
    load.cache_clear()


def auth(x_ml_key: str = Header(default="")):
    if not secrets.compare_digest(x_ml_key.encode(), secret.encode()):
        raise HTTPException(401, "Private service")


@asynccontextmanager
async def ready(app):
    required = ["results.json", "v1.joblib", "v2.joblib"] + [f"bank-{b}.npz" for b in "ABC"]
    if not all((HOME / f).is_file() for f in required):
        train()
    app.state.report = json.loads((HOME / "results.json").read_text())
    load("v1")
    load("v2")
    yield


app = FastAPI(lifespan=ready, dependencies=[Depends(auth)], docs_url=None, redoc_url=None, openapi_url=None)


@lru_cache(maxsize=6)
def load(name):
    if artifacts is not None and name.startswith("candidate-"):
        blob = artifacts.get(artifact_key(name))
        if blob is None:
            raise HTTPException(404, "Unknown release")
        # Only deserialize a model signed for this release by our trainer.
        tag, payload = blob[:32], blob[32:]
        if not secrets.compare_digest(tag, signature(name, payload)):
            raise HTTPException(503, "Model verification failed")
        return joblib.load(io.BytesIO(payload))
    path = HOME / (name + ".joblib")
    if not path.is_file():
        raise HTTPException(404, "Unknown release")
    return joblib.load(path)


class Model(BaseModel):
    model: str = Field(pattern=r"^(v[12]|candidate-[0-9]+)$")
    bank: Bank


class Score(Model):
    payments: list[list[float]] = Field(default_factory=list, max_length=64)
    accounts: list[list[float]] = Field(default_factory=list, max_length=64)


class Example(BaseModel):
    bank: Bank
    task: Literal["T", "M"]
    features: list[float] = Field(min_length=13, max_length=17)
    label: Literal[0, 1]


class Training(BaseModel):
    id: int = Field(gt=0)
    examples: list[Example] = Field(min_length=1)


@app.get("/benchmark")
def benchmark():
    return app.state.report


@app.post("/score")
def score(query: Score):
    model = load(query.model)[query.bank]
    out = {}
    for task, rows, size in (("T", query.payments, 17), ("M", query.accounts, 13)):
        if any(len(row) != size or not np.isfinite(row).all() for row in rows):
            raise HTTPException(422, "Invalid feature vector")
        out[task] = infer(model[task], rows, True) if rows else []
    return out


@app.post("/explore")
def explore(query: Model, page: int = 0):
    start = page * 20
    with np.load(HOME / f"bank-{query.bank}.npz", allow_pickle=False) as src:
        total = len(src["facts"])
        if not 0 <= start < total:
            raise HTTPException(400, "No such page")
        sl = slice(start, start + 20)
        req = Score(**query.model_dump(), payments=src["payment"][sl].tolist(), accounts=src["account"][sl].tolist())
        return dict(**score(req), facts=src["facts"][sl].tolist(), total=total)


@app.post("/train")
def fit(query: Training):
    groups = {}
    for row in query.examples:
        if len(row.features) != (17 if row.task == "T" else 13):
            raise HTTPException(422, "Incorrect feature schema")
        groups.setdefault((row.bank, row.task), []).append(row.model_dump())
    gen = app.state.report["generator"]
    data, _ = generate(gen["seed"], gen["attempts"])
    with threadpool_limits(limits=2):
        fitted, fit_stats = train_version(data, 50, gen["seed"], groups)
    name = f"candidate-{query.id}"
    save_candidate(name, fitted)
    return dict(name=name, fit=fit_stats)

@app.post("/batch")
def batch(query: Model):
    """Bulk inference over the frozen request snapshots. No hidden labels or replies."""
    model = load(query.model)[query.bank]
    with np.load(HOME / f"bank-{query.bank}.npz", allow_pickle=False) as src:
        t = infer(model["T"], src["payment"])[0]
        m = infer(model["M"], src["account"])[0]
        return np.column_stack([src["facts"], t, m]).tolist()

