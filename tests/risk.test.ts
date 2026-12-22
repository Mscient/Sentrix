import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, detect, valid, history, features } from "../api/risk";
import { defaults } from "../shared/domain";
test("two posted branches, expiry, idempotence and versioned withdrawal", () => {
  const pattern = detect([...history, history[0]])!;
  assert.equal(pattern.paths.length, 2);
  assert.deepEqual(
    pattern.paths.map((p) => p.income),
    [20000, 12000],
  );
  assert.equal(valid(pattern, 58999, "X"), true);
  assert.equal(valid(pattern, 59000, "Y"), false);
  assert.equal(valid({ ...pattern, withdrawn: "corrected" }, 0, "X"), false);
  assert.equal(detect(history.slice(0, -1)), undefined);
});
test("policy preserves local risk, an indicator alone cannot stop a payment", () => {
  assert.equal(decide(23, 0, 0, true, true, false).outcome, "Posted");
  assert.equal(decide(23, 0, 2, true, false, false).outcome, "Verify");
  assert.equal(decide(23, 0, 3, true, false, false).outcome, "Ask");
  assert.equal(
    decide(23, 0, 3, true, false, false, "refund").outcome,
    "Stopped",
  );
  assert.equal(
    decide(75, 0, 3, true, true, false, "cancel").outcome,
    "Stopped",
  );
  assert.equal(decide(0, 98, 0, false, false, true).outcome, "Verify");
  assert.equal(features(history, "P8", "X", 0, defaults).median, 1750);
});
