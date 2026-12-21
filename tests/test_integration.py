"""Run only against an isolated test database. No payment or network integrations."""

import json
import os
from pathlib import Path
import secrets
import subprocess
import time
import unittest
import psycopg
from fastapi.testclient import TestClient
from sentrix.api import app
from sentrix.storage import connect, scope, drain, posted
from sentrix.worker import Models
from sentrix.learning import HOME


@unittest.skipUnless(
    os.getenv("SENTRIX_TEST_DB"), "Set SENTRIX_TEST_DB to a dedicated Postgres test database"
)
class Integration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        os.environ["SENTRIX_DATABASE_URL"] = os.environ["SENTRIX_TEST_DB"]
        os.environ["SENTRIX_PRESENTER_KEY"] = secrets.token_hex(24)
        cls.header = {"x-guard-request": "workspace"}
        cls.manager = TestClient(app, headers=cls.header)
        cls.host = cls.manager.__enter__()
        assert cls.host.post(
            "/api/session", json={"password": os.environ["SENTRIX_PRESENTER_KEY"]}
        ).is_success

    @classmethod
    def tearDownClass(cls):
        cls.manager.__exit__(None, None, None)

    def post(self, op, who=None, expect=200, **kwargs):
        c = who or self.host
        payload = {"op": op, "version": self.s.get("version"), "room": self.s.get("room"), **kwargs}
        if op == "read":
            payload.pop("version")
        r = c.post("/api/workspace", json=payload)
        self.assertEqual(r.status_code, expect, r.text[:300])
        result = r.json()
        if "version" in result:
            self.s = result
        return result

    def setUp(self):
        self.s = {}
        self.post("read")
        self.post("reset", kind="timely")

    def test_authorisation(self):
        guest = TestClient(app, headers=self.header)
        self.post("read", guest, 401)
        key = self.post("invite", target="customer")["invite"]
        values = self.post("read", guest, key=key)["values"]
        self.assertEqual(set(values), {"customer"})
        self.post("audit", guest, 403, key=key)
        self.post("read", TestClient(app, headers=self.header), 403, key=key)
        self.post("pay", guest, key=key)
        self.post("refund", guest, key=key)
        self.post("revoke", target="customer")
        self.post("read", guest, 403, key=key)
        a = self.post("invite", target="bankA")["invite"]
        v = self.post("read", guest, key=a)["values"]
        self.assertEqual(set(v["banks"]), {"A"})
        self.post(
            "review", guest, 403, key=a, bank="B", id="B-008", finding="Clear alert", reason="test"
        )
        self.post("accountReview", guest, 403, key=a, bank="B")
        self.post("withdraw", guest, 403, key=a)
        self.post("explore", guest, 403, key=a, bank="B")
        scored = self.post("explore", guest, key=a, bank="A", mode=3, page=0)
        self.assertEqual(len(scored["rows"]), 20)
        self.assertNotIn("truth", json.dumps(scored))
        self.assertNotIn("label", json.dumps(scored))
        cf = self.post("invite", target="cfis")["invite"]
        v = self.post("read", guest, key=cf)["values"]
        self.assertEqual(set(v), {"cfis"})
        self.assertNotIn("accountModel", json.dumps(v))
        self.post("pay", guest, 403, key=cf)
        self.post("withdraw", guest, key=cf, reason="Correction test")
        self.assertEqual(self.post("read")["values"]["banks"]["A"]["decision"]["signal"]["rev"], 12)

    def test_model_policy_and_ui(self):
        timeline = [self.s]
        prompt = self.post("pay")
        timeline.append(prompt)
        self.assertEqual(prompt["values"]["customer"]["view"], "ask")
        self.assertFalse(prompt["values"]["banks"]["B"]["canReviewAccount"])
        d = prompt["values"]["banks"]["A"]["decision"]
        self.assertLess(d["score"], 40)
        self.assertTrue(d["paymentModel"]["contributions"])
        self.post("refund", expect=409, version=self.s["version"] - 1)
        v = self.post("refund")["values"]
        timeline.append(self.s)
        self.assertEqual(len(v["cfis"]["edges"]), 9)
        self.assertEqual(v["control"]["comparison"]["credit"], 0)
        self.assertEqual(v["banks"]["A"]["decision"]["final"], "High")
        self.post("report")
        self.post(
            "review",
            id="A-017",
            bank="A",
            finding="Leave unresolved",
            reason="Investigate device history",
        )
        self.assertFalse(self.s["values"]["cfis"]["registry"])
        self.post(
            "review",
            id="A-017",
            bank="A",
            finding="Confirm attempted scam",
            reason="Synthetic verified customer review",
        )
        self.assertEqual(self.s["values"]["cfis"]["registry"][0]["version"], 2)
        self.post("refer", reason="Customer dispute")
        self.post("ack")
        self.assertEqual(self.s["values"]["banks"]["A"]["transfer"]["status"], "Under review")
        timeline.append(self.s)
        self.post("follow")
        self.assertTrue(self.post("pay")["values"]["banks"]["A"]["decision"]["reviewed"])
        self.post("reset", kind="late")
        v = self.post("pay")["values"]
        self.assertTrue(v["customer"]["posted"])
        self.assertTrue(v["banks"]["B"]["canReviewAccount"])
        self.assertTrue(v["banks"]["A"]["decision"]["lateReview"])
        self.assertIsNone(v["banks"]["A"]["decision"]["signal"])
        self.assertGreaterEqual(v["banks"]["B"]["onward"]["m"], 80)
        self.assertEqual(v["banks"]["B"]["onward"]["status"], "Verify")
        for _ in range(20):
            v = self.post("read")["values"]
            if len(v["cfis"]["edges"]) == 10:
                break
            time.sleep(0.12)
        self.assertEqual(len(v["cfis"]["edges"]), 10)
        timeline.append(self.s)
        self.post(
            "accountReview",
            bank="B",
            finding="Confirm mule interval",
            reason="Synthetic independent account finding",
        )
        self.assertEqual(self.s["values"]["cfis"]["registry"][0]["scope"], "Account interval")
        self.post("reset", kind="merchant")
        v = self.post("pay")["values"]
        self.assertTrue(v["customer"]["posted"])
        timeline.append(self.s)
        self.post("reset", kind="offline")
        self.assertFalse(self.post("pay")["values"]["cfis"]["edges"])
        timeline.append(self.s)
        self.post("configure", kind="timely", amount=87000, device=1, location=1, burst=6, mode=0)
        risk = self.post("pay")["values"]["banks"]["A"]["decision"]
        self.assertGreater(risk["score"], d["score"])
        self.assertEqual(risk["featuresRaw"][8], 6)
        timeline.append(self.s)
        repeated = self.post("start", kind="timely", repeatInputs=True)["values"]["control"]
        self.assertEqual((repeated["amount"], repeated["mode"], repeated["burst"]), (87000, 0, 6))
        self.post("start", kind="timely")
        self.post("next")
        self.assertEqual(len(self.s["values"]["cfis"]["edges"]), 1)
        self.post("finish")
        self.post("withdraw", reason="Synthetic correction case")
        self.assertTrue(self.post("pay")["values"]["customer"]["posted"])
        if os.getenv("SENTRIX_TEST_UI"):
            subprocess.run(
                ["node", "tests/render.mjs"], input=json.dumps(timeline), text=True, check=True
            )

    def test_rollback_and_cancel(self):
        self.post("pay")
        self.assertFalse(self.post("cancel")["values"]["banks"]["A"]["queue"])
        self.post("report", expect=409)
        v = self.s["values"]["control"]
        self.post("release", to=v["previous"], reason="Rehearse switch")
        self.assertEqual(self.s["values"]["control"]["model"], v["model"])
        self.post("reset", kind="timely")
        self.assertEqual(self.s["values"]["control"]["model"], v["previous"])
        self.post("release", to=v["active"], reason="Restore original")
        self.post("reset", kind="timely")
        self.assertEqual(self.s["values"]["control"]["model"], v["active"])

    def test_schema_and_idempotence(self):
        for bank, other in [
            ("A", "sx_bank_b.ledger"),
            ("cfis", "sx_bank_a.labels"),
            ("B", "sx_cfis.edges"),
        ]:
            with self.assertRaises(psycopg.errors.InsufficientPrivilege):
                with connect() as db, scope(db, bank) as q:
                    q.execute("SELECT * FROM " + other)
        run = self.s["values"]["control"]["number"]
        with connect() as db:
            self.assertFalse(posted(db, run, "H-1", -13000, 500000, "P1", "X", "C", "B"))
            self.assertEqual(drain(db, run), 0)
            with scope(db, "control") as q:
                total = q.execute(
                    "SELECT sum(paise-50000000) AS total FROM balances WHERE run=%s", (run,)
                ).fetchone()
                self.assertEqual(total["total"], 0)

    @unittest.skipUnless(os.getenv("SENTRIX_TEST_TRAIN"), "Optional full retraining cycle")
    def test_training(self):
        self.post("pay")
        self.post("refund")
        self.post(
            "review",
            id="A-017",
            bank="A",
            finding="Confirm attempted scam",
            reason="Independent simulated review",
        )
        self.post("retrain")
        limit = time.monotonic() + 240
        while time.monotonic() < limit:
            job = self.post("read")["values"]["control"]["job"]
            if job["status"] not in ("pending", "running"):
                break
            time.sleep(0.4)
        self.assertEqual(job["status"], "ready", job)
        self.assertGreaterEqual(job["details"]["examples"], 1)
        self.assertTrue((HOME / (job["details"]["model"] + ".joblib")).is_file())
