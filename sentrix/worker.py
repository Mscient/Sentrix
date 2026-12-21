"""Single local worker for event delivery and review-based model candidates."""

import json
import logging
import time
from threading import Event, Thread

import joblib
from psycopg.types.json import Jsonb
from threadpoolctl import threadpool_limits

from .data import BANKS, generate
from .learning import HOME, train_version, save, FEATURE_VERSION, POLICY_VERSION, LABEL_VERSION
from .storage import connect, scope, record, workspace, save_state, drain

log = logging.getLogger("sentrix")


def millis():
    return int(time.time() * 1000)


class Models:
    def __init__(self):
        self.report = json.loads((HOME / "results.json").read_text())
        self.cache = {}
        self.shutdown = Event()
        self.thread = Thread(target=self.run, daemon=True)

    def load(self, version):
        if version not in self.cache:
            if version not in ("v1", "v2") and not (
                version.startswith("candidate-") and version[10:].isdigit()
            ):
                raise ValueError("Invalid model identifier")
            self.cache[version] = joblib.load(HOME / (version + ".joblib"))
        return self.cache[version]

    def start(self):
        with connect() as db, scope(db, "control") as q:
            q.execute("UPDATE jobs SET status='pending' WHERE status='running'")
            for name in ("v1", "v2"):
                self.load(name)
                q.execute(
                    """INSERT INTO releases VALUES(%s,%s)
                          ON CONFLICT(name) DO UPDATE SET metadata=EXCLUDED.metadata""",
                    (name, Jsonb(self.metadata(name, self.report["models"][name]))),
                )
        self.thread.start()

    @staticmethod
    def metadata(name, report):
        return dict(
            name=name,
            fit=report,
            features=FEATURE_VERSION,
            policy=POLICY_VERSION,
            labels=LABEL_VERSION,
            validationAP=round(
                sum(t["validationAP"] for bank in report.values() for t in bank.values()) / 6, 5
            ),
        )

    @staticmethod
    def examples(db, cutoff):
        result = {}
        for bank in BANKS:
            with scope(db, bank) as q:
                rows = q.execute(
                    """SELECT DISTINCT ON (run,ref,task) run,ref,task,features,label,version FROM labels
                    WHERE stamp<=%s ORDER BY run,ref,task,version DESC""",
                    (cutoff,),
                ).fetchall()
                for r in rows:
                    if r["label"] is not None:
                        result.setdefault((bank, r["task"]), []).append(r)
        return result

    def cycle(self):
        with connect() as db:
            row = workspace(db)
            if not row:
                return
            s = row["state"]
            with scope(db, "control") as q:
                pending = q.execute("SELECT DISTINCT run FROM outbox WHERE NOT sent").fetchall()
            for entry in pending:
                if drain(db, entry["run"]) and entry["run"] == s["number"]:
                    save_state(db, s, row["version"] + 1)
            with scope(db, "control") as q:
                job = q.execute("""UPDATE jobs SET status='running' WHERE id=(
                      SELECT id FROM jobs WHERE status='pending' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
                      RETURNING *""").fetchone()
            if not job:
                return
            examples = self.examples(db, job["created"])
        try:
            gen = self.report["generator"]
            rows, _ = generate(gen["seed"], gen["attempts"])
            with threadpool_limits(limits=2):
                fitted, report = train_version(rows, 50, gen["seed"], examples)
            name = "candidate-" + str(job["id"])
            save(fitted, HOME / (name + ".joblib"))
            metadata = self.metadata(name, report)
            status = "ready"
            details = dict(
                model=name,
                examples=sum(map(len, examples.values())),
                validationAP=metadata["validationAP"],
            )
        except Exception:
            log.exception("Candidate training failed")
            status = "failed"
            details = {"error": "Training failed. Inspect the server log."}
        with connect() as db:
            row = workspace(db)
            if status == "ready" and self.examples(db, millis()) != examples:
                status = "superseded"
                details = {"error": "Labels changed while fitting. Retrain with the latest labels."}
            with scope(db, "control") as q:
                if status == "ready":
                    q.execute("INSERT INTO releases VALUES(%s,%s)", (name, Jsonb(metadata)))
                q.execute(
                    "UPDATE jobs SET status=%s,details=%s WHERE id=%s",
                    (status, Jsonb(details), job["id"]),
                )
            save_state(db, row["state"], row["version"] + 1)
            record(db, job["actor"], "host", "Candidate " + status, row["version"] + 1, millis())

    def run(self):
        while not self.shutdown.wait(0.5):
            try:
                self.cycle()
            except Exception:
                log.exception("Background work will retry")
                self.shutdown.wait(2)
