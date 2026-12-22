import { randomUUID } from "node:crypto";
import { z } from "zod";
import { audit, check, Fault, json, type Auth, type Tx } from "./db";
import { freshRoom, project, transition } from "./guided/room.mjs";

const views = [
  "present",
  "bank",
  "upi",
  "cfis",
  "queue",
  "trail",
  "account",
  "scorecard",
  "models",
  "replay",
  "guide",
  "lab",
] as const;
export const guidedRequest = z
  .object({
    op: z.enum([
      "read",
      "start",
      "reset",
      "next",
      "finish",
      "withdraw",
      "pay",
      "send",
      "refund",
      "cancel",
      "review",
      "report",
      "refer",
      "ack",
      "rollback",
    ]),
    room: z.string().uuid().optional(),
    version: z.number().int().positive().optional(),
    view: z.enum(views).catch("present"),
    kind: z.enum(["timely", "late", "offline", "merchant"]).optional(),
    bank: z.enum(["A", "B", "C"]).optional(),
    id: z.string().max(20).optional(),
    finding: z.string().max(80).optional(),
    reason: z.string().max(800).optional(),
    model: z.enum(["Payment T", "Account M"]).optional(),
    to: z.enum(["v1", "v2"]).optional(),
  })
  .strict();

// A separate event history keeps scripted examples and rehearsal labels out of
// the trained workspace's ledger, outbox, release history and training set.
export async function setupGuided(tx: Tx) {
  // Runs on fresh installations and existing volumes under the setup lock.
  await tx.$executeRaw`CREATE TABLE IF NOT EXISTS sx_control."Guided" (
    "id" INTEGER PRIMARY KEY, "room" TEXT NOT NULL, "version" INTEGER NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL, "state" JSONB NOT NULL
  )`;
}

export async function guided(
  tx: Tx,
  a: Auth,
  expires: Date,
  body: z.infer<typeof guidedRequest>,
) {
  const { op, view } = body;
  const now = Date.now();
  const where = { id: 1 };
  let row = await tx.guided.findUnique({ where });
  if (!row || +row.expires <= now) {
    check(op === "read", "The simulation ended. Reload to begin again.", 409);
    // Only a full read holds the startup lock needed to renew a room.
    if (body.version !== undefined) return { expired: true };
    const initial = {
      room: randomUUID(),
      version: 1,
      expires: new Date(now + 86400000),
      state: json(freshRoom()),
    };
    row = await tx.guided.upsert({
      where,
      create: { ...where, ...initial },
      update: initial,
    });
  }
  const matches = body.room === row.room && body.version === row.version;
  if (op === "read" && matches) return { unchanged: true };

  const actor = a.id.slice(0, 8);
  let data = row.state;
  let version = row.version;
  if (op !== "read") {
    check(matches, "This screen changed. Check the newest result.", 409);
    try {
      data = transition(data, a.role, op, body, actor, now);
    } catch (e) {
      if (e instanceof Error && "status" in e && typeof e.status === "number")
        throw new Fault(e.message, e.status);
      throw e;
    }
    await tx.guided.update({
      where,
      data: { state: json(data), version: ++version },
    });
  }
  const values = project(data, a.role);
  const detail =
    op === "read"
      ? "Read " + view
      : op === "review"
        ? "Review " + body.id
        : op === "rollback"
          ? "Rehearse " + body.to
          : op;
  await audit(
    tx,
    a,
    (data as { n: number }).n,
    `Guided r${version} · ${detail}`,
  );
  for (const r of values.cfis?.registry || [])
    Object.assign(r, { expires: +row.expires });
  return {
    role: a.role,
    room: row.room,
    version,
    expires: Math.min(+expires, +row.expires),
    user: { name: "Session " + actor, actor },
    values,
  };
}
