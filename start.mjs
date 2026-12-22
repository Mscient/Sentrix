import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setTimeout as pause } from "node:timers/promises";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const file = ".env.sentrix";
if (!existsSync(file))
  writeFileSync(
    file,
    [
      "PRESENTER_KEY",
      "POSTGRES_PASSWORD",
      "SENTRIX_DB_PASSWORD",
      "ML_KEY",
      "JWT_SECRET",
    ]
      .map((name) => name + "=" + randomBytes(32).toString("hex"))
      .join("\n") + "\n",
    { mode: 0o600, flag: "wx" },
  );
if (process.argv.includes("--prepare-only")) {
  console.log("Local keys ready in .env.sentrix");
  process.exit(0);
}
const stop = process.argv.includes("--stop");
const cmd = spawnSync(
  "docker",
  [
    "compose",
    "--env-file",
    file,
    ...(stop ? ["down"] : ["up", "--build", "-d"]),
  ],
  { stdio: "inherit" },
);
if (cmd.status !== 0) {
  console.error(
    "Start Docker Desktop with Linux containers and Docker Compose v2, then retry.",
  );
  process.exit(1);
}
if (stop) process.exit(0);
for (let i = 0; i < 120; i++) {
  try {
    const r = await fetch("http://127.0.0.1:8000/api/health", {
      signal: AbortSignal.timeout(3000),
    });
    if (r.ok && (await r.json()).ready) {
      console.log(
        "Open http://127.0.0.1:8000 and use PRESENTER_KEY from .env.sentrix. Keep the file private.",
      );
      process.exit(0);
    }
  } catch {}
  await pause(2000);
}
console.error(
  "Check startup with docker compose --env-file .env.sentrix logs app ml",
);
process.exit(1);
