import unittest
import numpy as np
from sentrix.risk import Cache, Graph, Profile, MINUTE, DAY, signal, decide, band
from sentrix.learning import infer, HOME
from sentrix.explorer import snapshots
import joblib


class Rules(unittest.TestCase):
    def test_policy(self):
        self.assertEqual(
            [band(n) for n in [0, 39, 40, 74, 75, 100]],
            ["Low", "Low", "Medium", "Medium", "High", "High"],
        )
        self.assertFalse(decide(20, mode=0, reviewed=True, graph=True)["prompt"])
        self.assertEqual(decide(15, mode=1, graph=True)["final"], "Low")
        self.assertEqual(decide(39, reviewed=True)["final"], "Medium")
        self.assertEqual(decide(40, reviewed=True)["final"], "High")
        self.assertEqual(decide(40, graph=True)["final"], "Medium")
        self.assertEqual(decide(20, mule=99, unusual=False)["final"], "Low")
        self.assertEqual(decide(20, mule=99, unusual=True)["final"], "Medium")
        self.assertIsNone(decide(12, reply="Receive a refund")["reply"])
        self.assertEqual(decide(12, graph=True, mode=2, reply="Receive a refund")["final"], "Medium")
        self.assertEqual(decide(12, graph=True, mode=3, reply="Receive a refund")["final"], "High")
        self.assertEqual(decide(1, restricted=True, reply="Send money")["action"], "Stopped")

    def test_offline_revocation(self):
        cache = Cache("A")
        msg = signal("X", 0, "A")
        self.assertTrue(cache.put(msg, 0))
        self.assertFalse(cache.put(dict(msg, signatureStub="bad", version=13), 20000))
        self.assertFalse(cache.put(dict(msg, audience="C", version=13), 20000))
        revoked = dict(msg, status="Withdrawn", version=13)
        # At t=20s the source revokes while delivery is disconnected.
        self.assertEqual(len(cache.lookup("X", 59999)), 1)
        self.assertFalse(cache.lookup("X", 60000))
        self.assertTrue(cache.put(revoked, 65000))
        self.assertFalse(cache.put(msg, 66000))
        self.assertFalse(cache.lookup("X", 66000))
        self.assertFalse(cache.lookup("Z", 66000))

    def test_graph(self):
        g = Graph()
        for token, bank in [("X", "B"), ("Z", "A")]:
            for i in range(3):
                g.post(token + str(i), i, "P" + str(i), token, 10000, bank)
        self.assertIsNone(g.post("one", 5000, "X", "Y", 29700, "B"))
        self.assertIsNone(g.post("one", 5000, "X", "Y", 29700, "B"))
        link = g.post("two", 7000, "Z", "Y", 28200, "A")
        self.assertEqual(link["id"], "G-42")
        self.assertEqual(len(g.links), 1)
        self.assertEqual(len(g.receipts["Y"]), 2)
        self.assertIsNone(g.post("three", 7001, "W", "Y", 50000, "C"))

    def test_profile(self):
        p = Profile()
        p.attempt(0, "a", 70000)
        self.assertEqual(p.features(1000, 200, "Y")[8], 1)
        self.assertEqual(p.account(1000)[0], 0)
        p.posted(2000, "X", 1000, True)
        self.assertEqual(p.account(3000)[0], 1)
        self.assertEqual(p.account(2001 + 10 * MINUTE)[0], 0)
        self.assertEqual(p.account(2001 + DAY)[7], 0)

    @unittest.skipUnless((HOME / "results.json").exists(), "Train a model bundle first")
    def test_holdout_and_tree_contributions(self):
        models = joblib.load(HOME / "v2.joblib")
        for bank in "ABC":
            t, m, facts = snapshots(bank)
            self.assertTrue(np.all(facts[:, 1] >= 75 * DAY))
            for task, matrix in [("T", t), ("M", m)]:
                prediction = infer(models[bank][task], matrix[:3], True)
                for row in prediction:
                    self.assertAlmostEqual(
                        sum(f["effect"] for f in row["contributions"]) + row["bias"],
                        row["margin"],
                        places=3,
                    )
                    self.assertLessEqual(row["score"], 100)
                    self.assertGreaterEqual(row["score"], 0)
