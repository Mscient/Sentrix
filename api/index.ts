import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import path from "node:path";
import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import jwt from "jsonwebtoken";
import { rateLimit } from "express-rate-limit";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import { z } from "zod";
import { isAxiosError } from "axios";
import { type Role, action, roles, banks, type Scores } from "../shared/domain";
import {
  prisma,
  transaction,
  env,
  logger,
  ml,
  report,
  Fault,
  setup,
  check,
  getRoom,
  audit,
  type Auth,
  type Tx,
} from "./db";
import { view, startup, change, authorise } from "./workspace";
import { guided, guidedRequest, setupGuided } from "./guided";
import { background } from "./jobs";
import { decide, DAY } from "./risk";

const app = express(),
  server = createServer(app);
const io = new Server(server, { serveClient: false, maxHttpBufferSize: 8192 });
const socketClients: Redis[] = [];
if (env.REDIS_URL) {
  // Screens on different instances must receive the same invalidations
  // and session revocations. Redis carries no dashboard snapshots.
  const pub = new Redis(env.REDIS_URL);
  const sub = pub.duplicate();
  socketClients.push(pub, sub);
  for (const client of socketClients)
    client.on("error", () => logger.warn("Realtime Redis unavailable"));
  io.adapter(createAdapter(pub, sub, { key: "sentrix:socket.io" }));
}
const hash = (key: string) => createHash("sha256").update(key).digest("hex");
const role = z.enum(["host", ...roles]);
const random = () => randomBytes(24).toString("hex");
function token(auth: Auth, expires: Date) {
  return jwt.sign(
    { ...auth, exp: Math.floor(+expires / 1000) },
    env.JWT_SECRET,
    { algorithm: "HS256", issuer: "sentrix", audience: "workspace" },
  );
}
function identity(input: unknown): Auth {
  try {
    const raw = jwt.verify(z.string().parse(input), env.JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: "sentrix",
      audience: "workspace",
    });
    return z.object({ id: z.string(), role }).parse(raw);
  } catch {
    throw new Fault("Sign in again.", 401);
  }
}
async function verify(tx: Tx, a: Auth) {
  const session = await tx.session.findUnique({ where: { id: a.id } });
  check(
    session?.claimed && session.role === a.role && session.expires > new Date(),
    "Session expired or revoked.",
    401,
  );
  return session.expires;
}
function auth(res: Response): Auth {
  return res.locals.auth;
}
function guarded<T>(
  res: Response,
  fn: (tx: Tx, a: Auth, expires: Date) => Promise<T>,
  write = false,
) {
  const a = auth(res);
  return transaction(async (tx) => {
    const expires = await verify(tx, a);
    return fn(tx, a, expires);
  }, write);
}
io.use(async (socket, next) => {
  try {
    await ready;
    const a = identity(socket.handshake.auth.token);
    await transaction((tx) => verify(tx, a));
    socket.data.actor = a;
    next();
  } catch {
    next(new Error("Sign in again."));
  }
});
io.on("connection", (socket) => {
  const a = socket.data.actor as Auth;
  socket.join(a.id);
  socket.join("role-" + a.role);
  const raw = jwt.decode(socket.handshake.auth.token) as jwt.JwtPayload;
  const timeout = setTimeout(
    () => socket.disconnect(true),
    Math.max(1, raw.exp! * 1000 - Date.now()),
  );
  socket.once("disconnect", () => clearTimeout(timeout));
});
// Socket messages only invalidate caches. Every payload is projected by the authenticated REST API.
const refresh = () => {
  io.emit("workspace:changed");
};
app.disable("x-powered-by");
if (env.hosted) app.set("trust proxy", 1);
app.use(
  "/api",
  (req, res, next) => {
    res.set({
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    const begin = performance.now();
    res.on("finish", () =>
      logger.info(
        {
          method: req.method,
          path: req.path,
          role: res.locals.auth?.role,
          status: res.statusCode,
          ms: +(performance.now() - begin).toFixed(2),
        },
        "request",
      ),
    );
    if (
      req.method === "POST" &&
      (!req.is("application/json") ||
        req.headers["sec-fetch-site"] === "cross-site")
    )
      return next(new Fault("Unsupported request", 403));
    next();
  },
  express.json({ limit: "12kb" }),
  async (_req, _res, next) => {
    await ready;
    next();
  },
);
app.get("/api/health", async (_req, res) => {
  await transaction((tx) => tx.room.count());
  res.json({ ready: true, model: report.selected });
});
app.post(
  "/api/session",
  rateLimit({ windowMs: 60000, limit: 30, skipSuccessfulRequests: true }),
  async (req, res) => {
    const input = z
      .union([
        z.object({ key: z.string().max(256) }).strict(),
        z.object({ invite: z.string().length(48) }).strict(),
      ])
      .parse(req.body);
    const result = await transaction(async (tx) => {
      const id = random();
      let selected: Role = "host";
      if ("invite" in input) {
        const digest = hash(input.invite);
        const seat = await tx.session.findUnique({ where: { id: digest } });
        check(
          seat && !seat.claimed && seat.expires > new Date(),
          "Invitation expired, revoked or claimed",
          403,
        );
        selected = role.parse(seat.role);
        await tx.session.delete({ where: { id: digest } });
      } else
        check(
          timingSafeEqual(
            Buffer.from(hash(input.key)),
            Buffer.from(hash(env.PRESENTER_KEY)),
          ),
          "Invalid presenter key",
          403,
        );
      const a = { id, role: selected };
      const expires = new Date(
        Date.now() + (selected === "host" ? 24 : 2) * 3600000,
      );
      await tx.session.create({ data: { ...a, expires, claimed: true } });
      await audit(tx, a, (await getRoom(tx)).run, "Sign in");
      return { token: token(a, expires), role: selected };
    }, true);
    res.json(result);
  },
);
app.use("/api", (req, res, next) => {
  res.locals.auth = identity(req.get("Authorization")?.replace(/^Bearer /, ""));
  next();
});
app.post("/api/logout", async (_req, res) => {
  await guarded(
    res,
    (tx, a) => tx.session.delete({ where: { id: a.id } }),
    true,
  );
  io.in(auth(res).id).disconnectSockets();
  res.json({ ok: true });
});
app.post("/api/seats", async (req, res) => {
  const input = z
    .object({ role: z.enum(roles), revoke: z.boolean().default(false) })
    .strict()
    .parse(req.body);
  const result = await guarded(
    res,
    async (tx, a) => {
      authorise(a);
      await tx.session.deleteMany({ where: { role: input.role } });
      const invite = random();
      if (!input.revoke)
        await tx.session.create({
          data: {
            role: input.role,
            id: hash(invite),
            claimed: false,
            expires: new Date(Date.now() + 600000),
          },
        });
      await audit(
        tx,
        a,
        (await getRoom(tx)).run,
        (input.revoke ? "Revoke " : "Invite ") + input.role,
      );
      return input.revoke ? {} : { invite };
    },
    true,
  );
  io.in("role-" + input.role).disconnectSockets();
  res.json(result);
});
app.post("/api/workspace", async (req, res) => {
  const body = guidedRequest.parse(req.body);
  const write = body.op !== "read";
  res.json(
    await guarded(
      res,
      (tx, a, expires) => guided(tx, a, expires, body),
      write || body.version === undefined,
    ),
  );
  if (write) {
    io.emit("guided:changed");
    void jobs.pump();
  }
});
app.get("/api/state", async (_req, res) => {
  res.json(await guarded(res, view));
});
app.get("/api/benchmark", async (_req, res) => {
  await guarded(res, async (_tx, a) => authorise(a));
  res.json(report);
});
app.get("/api/admin", async (_req, res) => {
  res.json(
    await guarded(res, async (tx, a) => {
      authorise(a);
      return {
        seats: await tx.session.findMany({
          where: { role: { not: "host" }, expires: { gt: new Date() } },
          select: { role: true, claimed: true, expires: true },
        }),
        releases: await tx.release.findMany({ orderBy: { created: "asc" } }),
        audit: await tx.audit.findMany({ take: 80, orderBy: { id: "desc" } }),
        job: await tx.outbox.findFirst({
          where: { kind: "train" },
          orderBy: { id: "desc" },
        }),
      };
    }),
  );
});
app.get("/api/batch", async (_req, res) => {
  const model = await guarded(res, async (tx, a) => {
    authorise(a);
    const room = await getRoom(tx);
    await audit(tx, a, room.run, "Three-bank playback");
    return room.state.control.model;
  });
  const start = performance.now();
  const rows = (
    await Promise.all(
      banks.map(async (bank) => {
        const { data } = await ml.post<number[][]>(
          "batch",
          { bank, model },
          { timeout: 25000 },
        );
        return data.map(([ref, t, paise, reviewed, graph, unusual, T, M]) => ({
          bank,
          ref,
          t,
          amount: paise / 100,
          T,
          M,
          actions: [0, 1, 2, 3].map(
            (mode) =>
              decide(T, M, mode, !!graph, !!reviewed, !!unusual).outcome,
          ),
        }));
      }),
    )
  )
    .flat()
    .sort((a, b) => a.t - b.t || a.ref - b.ref);
  res.json({ model, rows, ms: Math.round(performance.now() - start) });
});
app.get("/api/explore", async (req, res) => {
  const { bank, mode, page } = z
    .object({
      bank: z.enum(banks),
      mode: z.coerce.number().int().min(0).max(3),
      page: z.coerce.number().int().min(0).max(9999),
    })
    .parse(req.query);
  const model = await guarded(res, async (tx, a) => {
    authorise(a, "bank" + bank);
    await audit(tx, a, (await getRoom(tx)).run, "Explore " + bank);
    return (await getRoom(tx)).state.control.model;
  });
  const { data } = await ml.post<Scores & { facts: number[][]; total: number }>(
    "explore",
    { bank, model },
    { params: { page } },
  );
  res.json({
    total: data.total,
    rows: data.facts.map(([ref, time, amount, reviewed, graph, unusual], i) => {
      const T = data.T[i],
        M = data.M[i];
      return {
        ref,
        day: Math.floor(time / DAY) + 1,
        amount: amount / 100,
        T,
        M,
        ...decide(T.score, M.score, mode, !!graph, !!reviewed, !!unusual),
      };
    }),
  });
});
app.post("/api/actions", async (req, res) => {
  const { version, command } = z
    .object({ version: z.number().int().positive(), command: action })
    .strict()
    .parse(req.body);
  const next = await guarded(
    res,
    (tx, a) => change(tx, a, version, command),
    true,
  );
  res.json(next);
  refresh();
  void jobs.pump();
});
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Unknown endpoint" });
});
app.use(express.static("dist"));
app.get("/{*splat}", (_req, res) =>
  res.sendFile(path.resolve("dist/index.html")),
);
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status =
    err instanceof Fault
      ? err.status
      : err instanceof z.ZodError || err instanceof SyntaxError
        ? 400
        : isAxiosError(err)
          ? err.response?.status === 400
            ? 400
            : 503
          : 500;
  if (status >= 500)
    logger.error(
      { message: err instanceof Error ? err.message : "Unknown error" },
      "Request failed",
    );
  res.status(status).json({
    error:
      err instanceof Fault
        ? err.message
        : status === 400
          ? "Invalid inputs"
          : status === 503
            ? "ML service unavailable. Retry when ready."
            : "The operation could not be completed.",
  });
});
// The two images can start in either order. Listen for hosted traffic
// immediately, but hold API and socket access until the workspace is ready.
let jobs: Awaited<ReturnType<typeof background>>;
async function initialize() {
  for (let attempt = 0; ; attempt++) {
    try {
      await setup();
      break;
    } catch (error) {
      if (
        !env.hosted ||
        !isAxiosError(error) ||
        attempt >= 6 ||
        (error.response && error.response.status < 500)
      )
        throw error;
      logger.warn("Waiting for the model service");
      await delay(Math.min(1000 * 2 ** attempt, 5000));
    }
  }
  await startup();
  await transaction(setupGuided, true);
  jobs = await background(refresh);
  logger.info({ port: env.PORT }, "Sentrix ready");
}
const ready = initialize().catch((error) => {
  // Never dump an Axios request with its private service header.
  logger.error(
    { code: error?.code, status: error?.response?.status },
    "Workspace startup failed",
  );
  process.exit(1);
});
if (!env.hosted) await ready;
server.listen(env.PORT, env.BIND, () =>
  logger.info({ port: env.PORT }, "Sentrix listening"),
);
async function stop() {
  io.close();
  await jobs?.close();
  for (const client of socketClients) client.disconnect();
  await prisma.$disconnect();
  process.exit();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
