import assert from "node:assert/strict";
import { io } from "socket.io-client";
import { once } from "node:events";

const base = "http://127.0.0.1:" + (process.env.PORT || 8000);
async function request(path, token, body, status = 200) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(base + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json();
  assert.equal(
    res.status,
    status,
    path + " " + (body?.op || "") + " " + (data.error || ""),
  );
  return data;
}
const { token: host } = await request("session", null, {
  key: process.env.PRESENTER_KEY,
});
const trained = await request("state", host);
const seats = {};
for (const role of ["customer", "bankA", "bankB", "bankC", "cfis"]) {
  const { invite } = await request("seats", host, { role });
  seats[role] = (await request("session", null, { invite })).token;
  await request("session", null, { invite }, 403);
}
const { customer, bankA, bankB, bankC, cfis } = seats;
const read = (who = host) => request("workspace", who, { op: "read" });
let snap = await read();
if (process.env.EXPECT_TRAINED) {
  assert.ok(snap.trained, "The first workspace must use trained scoring");
  assert.equal(snap.trained.control.model, trained.control.model);
}
if (snap.trained)
  snap = await request("workspace", host, {
    op: "source",
    version: snap.version,
    room: snap.room,
    trained: false,
  });
const command = (op, fields = {}) => ({
  op,
  room: snap.room,
  version: snap.version,
  ...fields,
});
async function act(who, op, fields = {}) {
  snap = await request("workspace", who, command(op, fields));
  return snap.values;
}

await request("workspace", null, { op: "read" }, 401);
await request("workspace", customer, command("reset", { kind: "late" }), 403);
await request("workspace", host, command("read", { role: "cfis" }), 400);
await request("admin", bankA, undefined, 403);
await act(host, "start", { kind: "timely" });
await act(host, "next");
await act(host, "finish");
assert.deepEqual(Object.keys((await read(customer)).values), ["customer"]);
assert.deepEqual(Object.keys((await read(bankA)).values.banks), ["A"]);
assert.deepEqual(Object.keys((await read(bankC)).values.banks), ["C"]);
assert.deepEqual(Object.keys((await read(cfis)).values), ["cfis"]);
assert.equal(snap.values.cfis.edges.length, 9);
assert.deepEqual(await request("workspace", bankB, command("read")), {
  unchanged: true,
});
const stale = command("pay");
await request("workspace", bankA, stale, 403);
const socket = io(base, { auth: { token: bankA }, transports: ["websocket"] });
try {
  await once(socket, "connect", { signal: AbortSignal.timeout(8000) });
  const changed = once(socket, "guided:changed", {
    signal: AbortSignal.timeout(8000),
  });
  assert.equal((await act(customer, "pay")).customer.view, "ask");
  assert.deepEqual(await changed, []);
} finally {
  socket.disconnect();
}
await request("workspace", customer, stale, 409);
assert.equal((await act(customer, "refund")).customer.view, "stop");
await act(customer, "report");
const evidence = "Fictional evidence from the payer";
const review = {
  bank: "A",
  id: "A-017",
  finding: "Confirm attempted scam",
  reason: evidence,
};
await request("workspace", bankB, command("review", review), 403);
await request(
  "workspace",
  bankA,
  command("review", { ...review, reason: "x" }),
  400,
);
await act(bankA, "review", review);
const network = (await read(cfis)).values.cfis;
assert.equal(network.edges.length, 9);
assert.equal(network.registry[0].category, "Attempted scam");
assert(!JSON.stringify(network).includes(evidence));
assert(!JSON.stringify((await read(bankB)).values).includes(evidence));
await act(bankA, "refer", { reason: "Customer dispute" });
assert.equal((await act(bankB, "ack")).banks.B.transfer.status, "Under review");
await act(bankA, "review", { ...review, finding: "Leave unresolved" });
assert.equal((await read(cfis)).values.cfis.registry[0].category, "Suspended");
assert.equal(snap.values.banks.A.reviews["A-017"].past.length, 1);
await act(cfis, "withdraw", { reason: "A benign pattern" });
assert.equal(snap.values.cfis.link.version, 13);
assert.equal((await read(bankA)).values.banks.A.decision.status, "Stopped");
await act(host, "reset", { kind: "late" });
assert.equal((await act(customer, "pay")).customer.posted, true);
assert.equal((await read(bankB)).values.banks.B.onward.ref, "P-205");
await act(host, "reset", { kind: "offline" });
assert.equal(snap.values.cfis.online, false);
await act(host, "reset", { kind: "merchant" });
assert.equal((await act(customer, "pay")).customer.posted, true);
await act(host, "rollback", {
  model: "Account M",
  to: "v1",
  reason: "Rehearsal only",
});
assert.equal(snap.values.control.rollbacks[0].to, "v1");
const after = await request("state", host);
assert.equal(after.run, trained.run);
assert.equal(after.active, trained.active);
await act(host, "reset", { kind: "timely" });
// The presenter selects the scoring engine once for all linked screens.
await request("workspace", customer, command("source", { trained: true }), 403);
await request(
  "workspace",
  host,
  command("model", { command: { op: "follow" } }),
  409,
);
const prior = command("pay");
await act(host, "source", { trained: true });
await request("workspace", customer, prior, 409);
assert.equal((await read(bankA)).trained.role, "bankA");
const benchmark = await request("benchmark", host);
const evaluation = snap.values.evaluation;
assert.equal(
  evaluation.payments.n,
  benchmark.tests[evaluation.benchmark].variants[3].n,
);
assert.deepEqual(
  evaluation.payments,
  benchmark.tests[evaluation.benchmark].variants[3],
);
assert.equal(
  evaluation.accounts.found,
  Object.values(benchmark.tests[evaluation.benchmark].accounts).reduce(
    (sum, row) => sum + row.found,
    0,
  ),
);
const currentRelease = evaluation.releases.find(
  (r) => r.name === snap.trained.active,
);
assert.ok(currentRelease.T.total > 0 && currentRelease.M.total > 0);
for (const role of Object.values(seats)) {
  assert.ok(!("evaluation" in (await read(role)).values));
  await request("benchmark", role, undefined, 403);
}
assert(!("network" in (await read(bankA)).trained));
assert(!("banks" in (await read(cfis)).trained));
assert(!("banks" in (await read(customer)).trained));
await act(host, "model", {
  command: {
    op: "prepare",
    inputs: {
      mode: 3,
      amount: 5000,
      kind: "timely",
      burst: 0,
      device: 0,
      location: 0,
    },
  },
});
await act(host, "start", { kind: "timely" });
await act(host, "next");
await act(host, "finish");
assert.equal(snap.values.cfis.edges.length, 9);
assert.equal((await act(customer, "pay")).customer.view, "ask");
assert.equal((await act(customer, "refund")).customer.view, "stop");
await act(customer, "report");
const current = (await read(bankA)).values.banks.A;
assert.equal(
  current.decision.score,
  (await request("state", bankA)).banks.A.decisions.at(-1).T.score,
);
assert.equal(current.queue[0].id, "A-017");
const scored = await read();
assert.equal(scored.values.evaluation.run.decisions, 1);
assert.equal(
  scored.values.evaluation.run.maxMs,
  scored.trained.banks.A.decisions[0].ms,
);
assert.equal(scored.values.evaluation.run.posts, 9);
await request(
  "workspace",
  bankA,
  command("review", { ...review, id: "B-008" }),
  409,
);
await act(bankA, "review", review);
assert.equal(snap.values.banks.A.reviews["A-017"].finding, review.finding);
assert(!JSON.stringify(await read(cfis)).includes(evidence));
await act(bankA, "refer", { reason: "Customer dispute" });
assert.equal(
  (await read(bankB)).values.banks.B.transfer.reason,
  "Customer dispute",
);
await act(bankB, "ack");
await act(cfis, "withdraw", { reason: "Corrected model evidence" });
assert.equal(snap.values.cfis.link.status, "Withdrawn");
await act(host, "reset", { kind: "late" });
await act(customer, "pay");
const late = await read(bankB);
assert.equal(
  late.values.banks.B.onward.t,
  late.trained.banks.B.decisions.at(-1).T.score,
);
await act(host, "reset", { kind: "offline" });
assert.equal(snap.values.cfis.online, false);
await act(host, "reset", { kind: "merchant" });
assert.equal(snap.values.customer.amount, 19600);
await act(host, "reset", { kind: "timely" });
await act(host, "source", { trained: false });
assert.equal(snap.trained, undefined);
assert.equal(snap.values.customer.view, "ready");
console.log(
  "PASS single UI, shared engine selection, trained T/M, case review, privacy and all four scenarios.",
);
for (const role of Object.keys(seats)) {
  await request("seats", host, { role, revoke: true });
  await request("workspace", seats[role], { op: "read" }, 401);
}
assert(
  (await request("admin", host)).audit.some((row) =>
    row.verb.includes("Review A-017"),
  ),
);
await act(host, "source", { trained: true });
assert.equal(snap.trained.control.inputs.kind, "timely");
console.log(
  "PASS trained workspace, measured scorecard, active release and presenter-only summaries.",
);
await request("logout", host, {});
console.log(
  "PASS guided scenarios, role boundaries, revision conflicts, Socket.IO, reviews, referrals, expiry checks and release isolation.",
);
