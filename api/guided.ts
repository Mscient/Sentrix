import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  audit,
  check,
  Fault,
  json,
  getRoom,
  report,
  type Auth,
  type Tx,
  type Room,
} from "./db";
import { freshRoom, project, transition } from "./guided/room.mjs";

import { evaluation } from "./evaluation";
import { action, defaults, type Action, type Fit } from "../shared/domain";
import { change, view, authorise } from "./workspace";
import { dashboard, trainedId, type Demo } from "./dashboard";
import { findings } from "./guided/fixtures.js";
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
      "source",
      "model",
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
    trained: z.boolean().optional(),
    command: action.optional(),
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

type Request = z.infer<typeof guidedRequest>;

// Actions from the original controls use the existing trained command pipeline.
// Rehearsals and static example cases continue to use the reference history.
async function modelAction(
  tx: Tx,
  a: Auth,
  room: Room,
  body: Request,
): Promise<Action | null> {
  const { op } = body;
  if (op === "model") {
    check(
      body.command &&
        ["prepare", "train", "release", "follow", "review"].includes(
          body.command.op,
        ),
      "Unsupported model operation",
      400,
    );
    return body.command;
  }
  if (op === "start" || op === "reset") {
    check(body.kind, "Choose a scenario.", 400);
    const prev = room.state.control.inputs;
    const inputs =
      body.kind === prev.kind
        ? prev
        : {
            ...defaults,
            kind: body.kind,
            amount: body.kind === "merchant" ? 19600 : 5000,
          };
    return { op: "prepare", inputs, step: op === "start" };
  }
  if (op === "rollback") return null;
  if (op === "review") {
    if (!["A-017", "B-008", "B-009"].includes(body.id || "")) return null;
    check(body.bank && body.finding, "Missing review details", 400);
    authorise(a, "bank" + body.bank);
    const d = (await view(tx, a)).banks?.[body.bank]?.decisions.at(-1);
    check(
      d && body.id === trainedId(body.bank, d),
      "Select an active payment",
      409,
    );
    const finding = ["confirm", "clear", "open"][
      findings.indexOf(body.finding)
    ];
    return action.parse({
      op,
      bank: body.bank,
      task: "T",
      finding,
      reason: body.reason,
    });
  }
  return action.parse(
    op === "withdraw" || op === "refer" ? { op, reason: body.reason } : { op },
  );
}

// A separate event history keeps scripted examples and rehearsal labels out of
// the trained workspace's ledger, outbox, release history and training set.
export async function setupGuided(tx: Tx) {
  // Runs on fresh installations and existing volumes under the setup lock.
  await tx.$executeRaw`CREATE TABLE IF NOT EXISTS sx_control."Guided" (
    "id" INTEGER PRIMARY KEY, "room" TEXT NOT NULL, "version" INTEGER NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL, "state" JSONB NOT NULL
  )`;
  // Old default rooms have no source flag. Upgrade them once and keep
  // explicit presenter choices, invitations, and both event histories.
  await tx.$executeRaw`UPDATE sx_control."Guided"
    SET "state" = jsonb_set("state", '{trained}', 'true'), "version" = "version" + 1
    WHERE NOT ("state" ? 'trained')`;
}

export async function guided(
  tx: Tx,
  a: Auth,
  expires: Date,
  body: z.infer<typeof guidedRequest>,
) {
  const { op, view: screen } = body;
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
      state: json({ ...freshRoom(), trained: true }),
    };
    row = await tx.guided.upsert({
      where,
      create: { ...where, ...initial },
      update: initial,
    });
  }
  const demo = row.state as unknown as Demo;
  const actor = a.id.slice(0, 8);
  let room = demo.trained ? await getRoom(tx) : undefined;
  // One revision for the shared screen, including a change to either engine.
  let version = row.version + (room?.version ?? 0);
  const matches = body.room === row.room && body.version === version;
  if (op === "read" && matches) return { unchanged: true };
  let data = demo;
  if (op !== "read") {
    check(matches, "This screen changed. Check the newest result.", 409);
    if (op === "source") {
      authorise(a);
      check(body.trained !== undefined, "Select a scoring source.", 400);
      data.trained = body.trained;
      room = data.trained ? await getRoom(tx) : undefined;
      // Keep revisions monotonic when returning to the reference replay.
      row.version = version + 1;
      await tx.guided.update({
        where,
        data: { version: row.version, state: json(data) },
      });
    } else {
      check(room || op !== "model", "Choose trained scoring first.", 409);
      const command = room ? await modelAction(tx, a, room, body) : null;
      if (command && room) {
        await change(tx, a, room.version, command);
        room = await getRoom(tx);
      } else {
        try {
          data = transition(data, a.role, op, body, actor, now);
          // A reference reset constructs a new scenario. Keep its source
          // explicit so a later service restart does not switch it.
          data.trained = !!room;
        } catch (e) {
          if (
            e instanceof Error &&
            "status" in e &&
            typeof e.status === "number"
          )
            throw new Fault(e.message, e.status);
          throw e;
        }
        await tx.guided.update({
          where,
          data: { version: ++row.version, state: json(data) },
        });
      }
    }
    version = row.version + (room?.version ?? 0);
  }
  const trained = room ? await view(tx, a) : undefined;
  const values =
    trained && room ? dashboard(trained, room, data) : project(data, a.role);
  if (trained?.control && a.role === "host") {
    const name = trained.active!;
    const fit =
      report.models[name] ??
      ((
        await tx.release.findUniqueOrThrow({
          where: { name },
          select: { fit: true },
        })
      ).fit as unknown as Fit);
    Object.assign(values, { evaluation: evaluation(trained, report, fit) });
  }
  const detail =
    op === "read"
      ? "Read " + screen
      : op === "review"
        ? "Review " + body.id
        : op === "rollback"
          ? "Rehearse " + body.to
          : op;
  await audit(
    tx,
    a,
    room?.run ?? data.n,
    `${room ? "Trained" : "Guided"} r${version} · ${detail}`,
  );
  if (!trained)
    for (const r of (values.cfis as { registry?: object[] } | undefined)
      ?.registry || [])
      Object.assign(r, { expires: +row.expires });
  return {
    role: a.role,
    room: row.room,
    version,
    expires: Math.min(+expires, +row.expires),
    user: { name: "Session " + actor, actor },
    values,
    trained,
  };
}
