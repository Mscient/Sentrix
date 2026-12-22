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
for (const role of Object.keys(seats)) {
  await request("seats", host, { role, revoke: true });
  await request("workspace", seats[role], { op: "read" }, 401);
}
assert(
  (await request("admin", host)).audit.some((row) =>
    row.verb.includes("Review A-017"),
  ),
);
await request("logout", host, {});
console.log(
  "PASS guided scenarios, role boundaries, revision conflicts, Socket.IO, reviews, referrals, expiry checks and release isolation.",
);
