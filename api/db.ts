import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import pino from "pino";
import axios from "axios";
import {
  banks,
  type Role,
  type Bank,
  type BankView,
  type Network,
  type Customer,
  type Control,
  type Report,
  type Fit,
  type Edge,
  type Release,
} from "../shared/domain";
export const env = z
  .object({
    DATABASE_URL: z.string().startsWith("postgresql://"),
    JWT_SECRET: z.string().min(32),
    PRESENTER_KEY: z.string().min(24),
    ML_KEY: z.string().min(32),
    ML_URL: z.string().url().default("http://127.0.0.1:8010"),
    REDIS_HOST: z.string().default("127.0.0.1"),
    REDIS_PORT: z.coerce.number().default(6379),
    PORT: z.coerce.number().default(8000),
    BIND: z.string().default("127.0.0.1"),
  })
  .parse(process.env);
export const logger = pino({
  name: "sentrix",
  redact: ["password", "token", "req.headers.authorization"],
});
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
});
export const ml = axios.create({
  baseURL: env.ML_URL,
  headers: { "X-ML-Key": env.ML_KEY },
  timeout: 8000,
  proxy: false,
});
export let report: Report;
export type Tx = Prisma.TransactionClient;
export type Auth = { id: string; role: Role };
export class Fault extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function check(
  ok: unknown,
  message = "Access denied",
  status = 403,
): asserts ok {
  if (!ok) throw new Fault(message, status);
}
export type Room = {
  id: number;
  version: number;
  run: number;
  active: string;
  previous: string;
  state: { customer: Customer; control: Control };
};
export type Workspace = Room & {
  banks: Record<Bank, BankView>;
  network: Network;
};
export const json = (v: unknown): Prisma.InputJsonValue =>
  JSON.parse(JSON.stringify(v));
const roles = {
  A: "sx_bank_a",
  B: "sx_bank_b",
  C: "sx_bank_c",
  cfis: "sx_cfis",
  control: "sx_control",
} as const;
export async function scope(tx: Tx, key: keyof typeof roles) {
  // Only static role identifiers can reach the SQL command. SET LOCAL resets on commit or rollback.
  await tx.$executeRawUnsafe("SET LOCAL ROLE " + roles[key]);
}
export function transaction<T>(fn: (tx: Tx) => Promise<T>, write = false) {
  return prisma.$transaction(
    async (tx) => {
      await scope(tx, "control");
      if (write)
        await tx.$queryRaw`SELECT 1::integer AS locked FROM pg_advisory_xact_lock(772219)`;
      return fn(tx);
    },
    {
      timeout: 30000,
      maxWait: 10000,
      isolationLevel: write ? "ReadCommitted" : "RepeatableRead",
    },
  );
}
export async function getRoom(tx: Tx) {
  return (await tx.room.findUniqueOrThrow({
    where: { id: 1 },
  })) as unknown as Room;
}
export async function bankRows(tx: Tx, bank: Bank, run?: number) {
  await scope(tx, bank);
  const where = { run };
  const rows =
    bank === "A"
      ? await tx.bankA.findMany({ where })
      : bank === "B"
        ? await tx.bankB.findMany({ where })
        : await tx.bankC.findMany({ where });
  await scope(tx, "control");
  return rows
    .map((r) => ({ run: r.run, ...(r.data as unknown as BankView) }))
    .sort((a, b) => a.run - b.run);
}
export async function network(tx: Tx, run: number) {
  await scope(tx, "cfis");
  const r = await tx.network.findUniqueOrThrow({ where: { run } });
  await scope(tx, "control");
  return r.data as unknown as Network;
}
export async function load(tx: Tx, r: Room): Promise<Workspace> {
  const records = {} as Record<Bank, BankView>;
  for (const b of banks) records[b] = (await bankRows(tx, b, r.run))[0];
  return { ...r, banks: records, network: await network(tx, r.run) };
}
export async function store(tx: Tx, w: Workspace) {
  const { run, active, previous } = w;
  for (const b of banks) {
    await scope(tx, b);
    const data = json(w.banks[b]);
    const args = { where: { run }, create: { run, data }, update: { data } };
    if (b === "A") await tx.bankA.upsert(args);
    else if (b === "B") await tx.bankB.upsert(args);
    else await tx.bankC.upsert(args);
  }
  await scope(tx, "cfis");
  const data = json(w.network);
  await tx.network.upsert({
    where: { run },
    create: { run, data },
    update: { data },
  });
  await scope(tx, "control");
  const snapshot = {
    run,
    active,
    previous,
    version: ++w.version,
    state: json(w.state),
  };
  await tx.room.upsert({
    where: { id: 1 },
    create: { id: 1, ...snapshot },
    update: snapshot,
  });
}
export async function transfer(
  tx: Tx,
  w: Workspace,
  e: Edge,
  status = "Posted",
  immediate = false,
) {
  const run = w.run,
    paise = e.amount * 100;
  // The compound primary key is the posting idempotency key.
  await tx.transfer.create({
    data: { run, ref: e.ref, sender: e.from, recipient: e.to, paise, status },
  });
  if (status !== "Posted") return;
  for (const [token, delta] of [
    [e.from, -paise],
    [e.to, paise],
  ] as const)
    await tx.balance.upsert({
      where: { run_token: { run, token } },
      create: { run, token, paise: 50000000 + delta },
      update: { paise: { increment: delta } },
    });
  w.banks[e.a].ledger.push(e);
  w.banks[e.b].ledger.push(e);
  if (w.network.online) {
    if (immediate) w.network.edges.push(e);
    else
      await tx.outbox.create({
        data: {
          run,
          kind: "edge",
          status: "pending",
          message: JSON.stringify(e),
        },
      });
  }
}
export function metadata(name: string, fit: Fit): Release {
  return {
    name,
    fit,
    score: Number(
      (
        Object.values(fit)
          .flatMap((b) => [b.T.validationAP, b.M.validationAP])
          .reduce((a, b) => a + b, 0) / 6
      ).toFixed(5),
    ),
  };
}
export async function setup() {
  report = (await ml.get<Report>("/benchmark")).data;
  await transaction(async (tx) => {
    for (const [name, fit] of Object.entries(report.models)) {
      const release = metadata(name, fit);
      await tx.release.upsert({
        where: { name },
        create: { ...release, fit: json(fit) },
        update: {},
      });
    }
  }, true);
}
export function audit(tx: Tx, auth: Auth, run: number, verb: string) {
  return tx.audit.create({
    data: { actor: auth.id.slice(0, 8), role: auth.role, run, verb },
  });
}
