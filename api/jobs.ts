import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { type Edge, type Fit } from "../shared/domain";
import {
  transaction,
  ml,
  json,
  metadata,
  env,
  logger,
  network,
  scope,
  getRoom,
} from "./db";
import { examples } from "./workspace";
import { detect } from "./risk";

export async function background(refresh: () => void) {
  const connection = env.REDIS_URL
    ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: null })
    : new Redis({
        host: env.REDIS_HOST,
        port: env.REDIS_PORT,
        maxRetriesPerRequest: null,
      });
  connection.on("error", () => logger.warn("Redis unavailable"));
  const queue = new Queue("sentrix", { connection });
  const worker = new Worker(
    "sentrix",
    async (job) => {
      const id = Number(job.data.id);
      const payload = await transaction(async (tx) => {
        const row = await tx.outbox.findUnique({ where: { id } });
        if (!row || !["running", "pending"].includes(row.status)) return;
        if (row.kind === "edge") {
          const data = await network(tx, row.run);
          const e = JSON.parse(row.message) as Edge;
          if (!data.edges.some((x) => x.ref === e.ref)) data.edges.push(e);
          data.pattern ??= detect(data.edges);
          await scope(tx, "cfis");
          await tx.network.update({
            where: { run: row.run },
            data: { data: json(data) },
          });
          await scope(tx, "control");
          await tx.outbox.update({ where: { id }, data: { status: "done" } });
          return;
        }
        await tx.outbox.update({
          where: { id },
          data: {
            status: "running",
            message: "Fitting a candidate on resolved cases",
          },
        });
        return await examples(tx);
      }, true);
      refresh();
      if (!payload) return;
      const { data } = await ml.post<{ name: string; fit: Fit }>(
        "train",
        { id, examples: payload },
        { timeout: 240000 },
      );
      await transaction(async (tx) => {
        const fresh =
          JSON.stringify(payload) === JSON.stringify(await examples(tx));
        if (fresh) {
          const rel = metadata(data.name, data.fit);
          await tx.release.upsert({
            where: { name: rel.name },
            create: { ...rel, fit: json(rel.fit) },
            update: {},
          });
        }
        await tx.outbox.update({
          where: { id },
          data: {
            status: fresh ? "ready" : "superseded",
            message: fresh
              ? data.name + " · " + payload.length + " resolved examples"
              : "Reviews changed. Retrain to incorporate the latest revisions.",
          },
        });
        await tx.audit.create({
          data: {
            role: "worker",
            actor: "BullMQ",
            verb: "Candidate " + data.name + (fresh ? " ready" : " superseded"),
            run: (await getRoom(tx)).run,
          },
        });
      }, true);
      refresh();
    },
    { connection, concurrency: 2 },
  );
  worker.on("failed", async (job, err) => {
    logger.error(
      { job: job?.id, message: err.message },
      "Background job failure",
    );
    if (job && job.attemptsMade >= (job.opts.attempts || 1)) {
      await transaction(
        (tx) =>
          tx.outbox.updateMany({
            where: { id: job.data.id, status: { in: ["pending", "running"] } },
            data: {
              status: "failed",
              message: "Job failed. Check the application log.",
            },
          }),
        true,
      ).catch(() => logger.error("Could not record job failure"));
      refresh();
    }
  });
  worker.on("error", (e) =>
    logger.error({ message: e.message }, "Worker unavailable"),
  );
  queue.on("error", (e) =>
    logger.error({ message: e.message }, "Queue unavailable"),
  );
  let busy = false;
  async function pump() {
    if (busy) return;
    busy = true;
    try {
      const entries = await transaction((tx) =>
        tx.outbox.findMany({
          where: { status: { in: ["pending", "running"] } },
          select: { id: true, kind: true },
          orderBy: { id: "asc" },
          take: 50,
        }),
      );
      for (const row of entries)
        await queue.add(
          row.kind,
          { id: row.id },
          {
            jobId: "event-" + row.id,
            attempts: 3,
            backoff: { type: "exponential", delay: 1000 },
            removeOnComplete: 100,
            removeOnFail: 50,
          },
        );
    } catch {
      logger.warn("Durable outbox waiting for Redis or PostgreSQL");
    } finally {
      busy = false;
    }
  }
  // A container may have been suspended since the last write. Recover
  // outstanding work immediately and deduplicate it by stable outbox ID.
  void pump();
  const timer = setInterval(pump, env.hosted ? 5000 : 750);
  return {
    pump,
    close: async () => {
      clearInterval(timer);
      await worker.close();
      await queue.close();
      connection.disconnect();
    },
  };
}
