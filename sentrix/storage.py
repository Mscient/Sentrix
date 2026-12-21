"""PostgreSQL schema boundaries for a single synthetic installation.

A trusted coordinator selects a schema role for each operation. No schema role
has membership in, or grants on, another participant's schema.
"""

from contextlib import contextmanager
import os
import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb
from psycopg.rows import dict_row

SCHEMAS = {
    "A": "sx_bank_a",
    "B": "sx_bank_b",
    "C": "sx_bank_c",
    "cfis": "sx_cfis",
    "control": "sx_control",
}
DDL = {
    "control": """
CREATE TABLE IF NOT EXISTS workspace(
 id integer PRIMARY KEY, version bigint NOT NULL, state jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS auth(
 token text PRIMARY KEY, actor text NOT NULL, host boolean NOT NULL, expires bigint NOT NULL);
CREATE TABLE IF NOT EXISTS seats(
 role text PRIMARY KEY, digest text UNIQUE, actor text, deadline bigint, seen bigint);
CREATE TABLE IF NOT EXISTS audit(
 id bigserial PRIMARY KEY, stamp bigint, actor text, role text, verb text, version bigint);
CREATE TABLE IF NOT EXISTS releases(
 name text PRIMARY KEY, metadata jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS payments(
 run bigint, ref text, revision integer, at_ms bigint, state text, amount bigint,
 sender text, recipient text, PRIMARY KEY(run,ref));
CREATE TABLE IF NOT EXISTS balances(
 run bigint, token text, paise bigint CHECK(paise >= 0), PRIMARY KEY(run,token));
CREATE TABLE IF NOT EXISTS outbox(
 run bigint, ref text, payload jsonb NOT NULL, sent boolean DEFAULT false, PRIMARY KEY(run,ref));
CREATE TABLE IF NOT EXISTS jobs(
 id bigserial PRIMARY KEY, status text, details jsonb, actor text, created bigint);
""",
    "bank": """
CREATE TABLE IF NOT EXISTS ledger(
 run bigint, ref text, at_ms bigint, amount bigint, client text, peer text, other_bank text,
 direction text, action text, PRIMARY KEY(run,ref,direction));
CREATE TABLE IF NOT EXISTS decisions(
 run bigint, ref text, revision integer, evidence jsonb, PRIMARY KEY(run,ref,revision));
CREATE TABLE IF NOT EXISTS labels(
 run bigint, ref text, task text, version integer, finding text, label integer,
 reason text, actor text, stamp bigint, features jsonb,
 PRIMARY KEY(run,ref,task,version));
CREATE TABLE IF NOT EXISTS profiles(
 run bigint, token text, snapshot jsonb, PRIMARY KEY(run,token));
CREATE TABLE IF NOT EXISTS signals(
 run bigint, target text, evidence text, revision integer, message jsonb,
 PRIMARY KEY(run,target,evidence));
""",
    "cfis": """
CREATE TABLE IF NOT EXISTS edges(
 run bigint, ref text, at_ms bigint, sender text, recipient text, amount bigint,
 source text, target text, PRIMARY KEY(run,ref));
CREATE INDEX IF NOT EXISTS inbound ON edges(run,recipient,at_ms);
CREATE INDEX IF NOT EXISTS outbound ON edges(run,sender,at_ms);
CREATE TABLE IF NOT EXISTS patterns(run bigint PRIMARY KEY, payload jsonb);
CREATE TABLE IF NOT EXISTS registry(
 run bigint, evidence text, revision integer, data jsonb, PRIMARY KEY(run,evidence));
""",
}


def connect():
    return psycopg.connect(os.environ["SENTRIX_DATABASE_URL"], row_factory=dict_row, connect_timeout=8)


@contextmanager
def scope(conn, key):
    name = sql.Identifier(SCHEMAS[key])
    with conn.cursor() as cur:
        cur.execute(sql.SQL("SET LOCAL ROLE {}").format(name))
        cur.execute(sql.SQL("SET LOCAL search_path TO {},pg_catalog").format(name))
        yield cur
        cur.execute("RESET ROLE")
        cur.execute("SET LOCAL search_path TO pg_catalog")


def install():
    with connect() as db:
        db.execute("SELECT pg_advisory_xact_lock(234180)")
        bootstrap = db.execute(
            "SELECT rolsuper AS allowed FROM pg_roles WHERE rolname=current_user"
        ).fetchone()["allowed"]
        for key, role in SCHEMAS.items():
            if not bootstrap:
                with scope(db, key) as cur:
                    cur.execute(DDL.get(key, DDL["bank"]))
                continue
            identifier = sql.Identifier(role)
            if not db.execute("SELECT rolname FROM pg_roles WHERE rolname=%s", (role,)).fetchone():
                db.execute(sql.SQL("CREATE ROLE {} NOLOGIN NOINHERIT").format(identifier))
            db.execute(
                sql.SQL("CREATE SCHEMA IF NOT EXISTS {} AUTHORIZATION {}").format(identifier, identifier)
            )
            db.execute(sql.SQL("REVOKE ALL ON SCHEMA {} FROM PUBLIC").format(identifier))
            with scope(db, key) as cur:
                cur.execute(DDL.get(key, DDL["bank"]))


def workspace(db):
    with scope(db, "control") as q:
        return q.execute("SELECT version,state FROM workspace WHERE id=1 FOR UPDATE").fetchone()


def record(db, actor, role, action, version, now):
    with scope(db, "control") as q:
        q.execute(
            "INSERT INTO audit(stamp,actor,role,verb,version) VALUES(%s,%s,%s,%s,%s)",
            (now, actor, role, action, version),
        )


def save_state(db, state, version):
    with scope(db, "control") as q:
        q.execute(
            """INSERT INTO workspace VALUES(1,%s,%s)
                     ON CONFLICT(id) DO UPDATE SET state=EXCLUDED.state,version=EXCLUDED.version""",
            (version, Jsonb(state)),
        )


def insert_signal(db, bank, run, msg):
    with scope(db, bank) as q:
        q.execute(
            """INSERT INTO signals VALUES(%s,%s,%s,%s,%s)
          ON CONFLICT(run,target,evidence) DO UPDATE SET revision=EXCLUDED.revision,message=EXCLUDED.message
          WHERE signals.revision < EXCLUDED.revision""",
            (run, msg["target"], msg["id"], msg["version"], Jsonb(msg)),
        )


def posted(db, run, ref, t, amount, sender, recipient, a, b, status="Posted", revision=1, online=True):
    """Debit, credit, ledgers and outbox share one transaction and idempotency key."""
    with scope(db, "control") as q:
        row = q.execute(
            """INSERT INTO payments VALUES(%s,%s,%s,%s,%s,%s,%s,%s)
             ON CONFLICT DO NOTHING RETURNING ref""",
            (run, ref, revision, t, status, amount, sender, recipient),
        ).fetchone()
        if not row:
            prior = q.execute("SELECT * FROM payments WHERE run=%s AND ref=%s", (run, ref)).fetchone()
            if (
                prior["revision"],
                prior["amount"],
                prior["sender"],
                prior["recipient"],
                prior["state"],
            ) != (revision, amount, sender, recipient, status):
                raise ValueError("Conflicting duplicate payment")
            return False
        if status == "Posted":
            for account, delta in [(sender, -amount), (recipient, amount)]:
                q.execute(
                    "INSERT INTO balances VALUES(%s,%s,50000000) ON CONFLICT DO NOTHING", (run, account)
                )
                q.execute(
                    "UPDATE balances SET paise=paise+%s WHERE run=%s AND token=%s", (delta, run, account)
                )
            if online:
                q.execute(
                    "INSERT INTO outbox(run,ref,payload) VALUES(%s,%s,%s)",
                    (run, ref, Jsonb([run, ref, t, sender, recipient, amount, a, b])),
                )
    for bank, local, peer, other, direction in [
        (a, sender, recipient, b, "Debit"),
        (b, recipient, sender, a, "Credit"),
    ]:
        if status != "Posted" and direction == "Credit":
            continue
        with scope(db, bank) as q:
            q.execute(
                "INSERT INTO ledger VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (run, ref, t, amount, local, peer, other, direction, status),
            )
    return True


def drain(db, run):
    """Idempotent consumer. A retry cannot double-count a posting."""
    with scope(db, "control") as q:
        batch = q.execute(
            """SELECT ref,payload FROM outbox WHERE run=%s AND NOT sent
                           ORDER BY ref FOR UPDATE SKIP LOCKED""",
            (run,),
        ).fetchall()
    if batch:
        with scope(db, "cfis") as q:
            q.executemany(
                "INSERT INTO edges VALUES(%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING",
                [x["payload"] for x in batch],
            )
        with scope(db, "control") as q:
            q.executemany(
                "UPDATE outbox SET sent=true WHERE run=%s AND ref=%s", [(run, x["ref"]) for x in batch]
            )
    return len(batch)
