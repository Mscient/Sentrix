import assert from "node:assert/strict";
import axios from "axios";
import { io } from "socket.io-client";

import { type State, type Action, defaults } from "../shared/domain";
import { prisma, transaction, scope } from "../api/db";
import { setupGuided } from "../api/guided";

// Simulate an upgrade inside a transaction that always rolls back. The
// assertions cover both old defaults and an explicit rehearsal selection.
const rollback = new Error("end of upgrade fixture");
await assert.rejects(
  transaction(async (tx) => {
    const where = { id: 1 };
    const fixture = {
      room: "compatibility-check",
      version: 41,
      expires: new Date(Date.now() + 60000),
      state: { n: 3, events: ["prepare", "pay"] },
    };
    await tx.guided.upsert({
      where,
      create: { ...where, ...fixture },
      update: fixture,
    });
    await setupGuided(tx);
    const migrated = await tx.guided.findUniqueOrThrow({ where });
    assert.equal(migrated.version, 42);
    assert.equal(migrated.room, fixture.room);
    assert.deepEqual(migrated.state, { ...fixture.state, trained: true });
    const replay = { ...fixture.state, trained: false };
    await tx.guided.update({ where, data: { state: replay } });
    await setupGuided(tx);
    const preserved = await tx.guided.findUniqueOrThrow({ where });
    assert.equal(preserved.version, 42);
    assert.deepEqual(preserved.state, replay);
    throw rollback;
  }, true),
  (e) => e === rollback,
);
console.log(
  "PASS upgrade preserves replay history, chosen source and room identity",
);
const root = "http://127.0.0.1:" + (process.env.PORT || 8000);
const client = (token?: string) =>
  axios.create({
    baseURL: root + "/api",
    proxy: false,
    headers: token ? { Authorization: "Bearer " + token } : {},
    timeout: 20000,
  });
const token = (
  await client().post("/session", { key: process.env.PRESENTER_KEY })
).data.token;
const host = client(token);
const invite = async (role: string) =>
  (await host.post("/seats", { role })).data.invite as string;
const key = await invite("customer");
const customer = client(
  (await client().post("/session", { invite: key })).data.token,
);
const denied = (status: number) => (err: unknown) =>
  axios.isAxiosError(err) && err.response?.status === status;
await assert.rejects(client().post("/session", { invite: key }), denied(403));
await assert.rejects(client().get("/state"), denied(401));
await assert.rejects(customer.get("/admin"), denied(403));
const socket = io(root, {
  auth: { token },
  transports: ["websocket"],
  timeout: 5000,
});
function waitEvent(name: string) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(name + " timeout")), 5000);
    socket.once(name, () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
await waitEvent("connect");
const state = async () => (await host.get<State>("/state")).data;
let s = await state();
const act = async (command: Action, agent = host) =>
  (s = (await agent.post<State>("/actions", { version: s.version, command }))
    .data);
async function prepare(kind: typeof defaults.kind) {
  await act({
    op: "prepare",
    inputs: { ...defaults, kind, amount: kind === "merchant" ? 19600 : 5000 },
  });
}
const event = waitEvent("workspace:changed");
await prepare("timely");
await event;
const guest = (await customer.get("/state")).data;
assert.ok(guest.customer && !guest.control && !guest.network && !guest.banks);
await assert.rejects(
  act({ op: "withdraw", reason: "wrong role" }, customer),
  denied(403),
);
const v = s.version;
await act({ op: "pay" }, customer);
await assert.rejects(
  host.post("/actions", { version: v, command: { op: "pay" } }),
  denied(409),
);
assert.equal(s.customer?.phase, "ask");
await act({ op: "refund" }, customer);
s = await state();
assert.equal(s.customer?.outcome, "Stopped");
assert.equal(s.network?.edges.length, 9);
assert.equal(s.banks?.A?.decisions.at(-1)?.final, "High");
assert.equal(s.banks?.A?.decisions[0].T.score, 23);
await act({ op: "report" });
await act({
  op: "review",
  task: "T",
  bank: "A",
  finding: "confirm",
  reason: "Synthetic case evidence",
});
assert.equal(s.network?.registry.length, 1);
await act({ op: "refer" });
await act({ op: "ack" });
await act({ op: "follow" });
await act({ op: "pay" });
assert.equal(s.banks?.A?.decisions[0].signal, "Reviewed");
await prepare("late");
await act({ op: "pay" });
assert.equal(s.customer?.outcome, "Posted");
assert.equal(s.banks?.B?.decisions[0].outcome, "Verify");
assert.ok(s.banks!.B!.decisions[0].M.score >= 80);
for (let i = 0; i < 50 && s.network?.edges.length !== 10; i++) {
  await new Promise((r) => setTimeout(r, 200));
  s = await state();
}
assert.equal(s.network?.edges.length, 10);
const totals = await transaction((tx) =>
  tx.balance.aggregate({
    where: { run: s.run },
    _sum: { paise: true },
    _count: true,
  }),
);
assert.equal(totals._sum.paise, totals._count * 50000000);
await assert.rejects(
  transaction(async (tx) => {
    await scope(tx, "A");
    await tx.bankB.findMany();
  }),
);
await act({
  op: "review",
  task: "M",
  bank: "B",
  finding: "confirm",
  reason: "Independent synthetic interval",
});
await host.post("/seats", { role: "customer", revoke: true });
await assert.rejects(customer.get("/state"), denied(401));
for (const role of ["bankA", "cfis"]) {
  const c = client(
    (await client().post("/session", { invite: await invite(role) })).data
      .token,
  );
  const r = (await c.get("/state")).data;
  assert.equal(!!r.banks, role === "bankA");
  if (r.banks) assert.deepEqual(Object.keys(r.banks), ["A"]);
  assert.equal(!!r.network, role === "cfis");
  await assert.rejects(c.get("/explore?bank=B&mode=3&page=0"), denied(403));
}
await prepare("merchant");
await act({ op: "pay" });
assert.equal(s.customer?.outcome, "Posted");
await prepare("offline");
await act({ op: "pay" });
assert.equal(s.network?.edges.length, 0);
await prepare("timely");
await act({ op: "withdraw", reason: "Corrected evidence" });
await act({ op: "pay" });
assert.equal(s.customer?.outcome, "Posted");
const rows = (await host.get("/explore?bank=A&mode=3&page=0")).data.rows;
assert.equal(rows.length, 20);
assert.ok(!JSON.stringify(rows).includes('"truth"'));
console.log(
  "PASS roles, claims, stale writes, Socket.IO, refund, late delivery, CFIS, account review, BullMQ outbox, isolation, merchant, offline, withdrawal, explorer",
);
if (process.env.TEST_TRAIN) {
  await act({ op: "train" });
  let job;
  for (let i = 0; i < 240; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    job = (await host.get("/admin")).data.job;
    if (!["pending", "running"].includes(job.status)) break;
  }
  assert.equal(job.status, "ready");
  const name = "candidate-" + job.id;
  const active = s.active!;
  const releases = (await host.get("/admin")).data.releases as {
    name: string;
    score: number;
  }[];
  if (
    releases.find((r) => r.name === name)!.score >=
    releases.find((r) => r.name === active)!.score
  ) {
    await act({ op: "release", name, reason: "Test approved candidate" });
    assert.equal(s.control?.model, active);
    await prepare("timely");
    await act({ op: "pay" });
    assert.equal(s.control?.model, name);
    console.log("Candidate replay T", s.banks?.A?.decisions[0].T.score);
    await act({ op: "release", name: active, reason: "Test rollback" });
  } else
    await assert.rejects(
      act({ op: "release", name, reason: "Test blocked candidate" }),
      denied(409),
    );
  console.log("PASS training and validation gate");
}
await prepare("timely");
await assert.rejects(client().get("/batch"), denied(401));
const batch = (await host.get("/batch")).data;
assert.equal(batch.rows.length, 16667);
assert.equal(
  batch.rows.filter((r: { actions: string[] }) => r.actions[0] !== "Posted")
    .length,
  904,
);
assert.equal(
  batch.rows.filter((r: { actions: string[] }) => r.actions[3] !== "Posted")
    .length,
  952,
);
console.log("PASS Scale Lab matches saved per-policy flag counts");
socket.disconnect();
await host.post("/logout", {});
await assert.rejects(host.get("/state"), denied(401));
await prisma.$disconnect();
