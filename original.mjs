// Launch the unmodified published application in its own local development mode.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("./published-platform/", import.meta.url)));
if (Number(process.versions.node.split(".")[0]) < 24) {
  console.error("Install Node.js 24 or newer to use this launcher.");
  process.exit(1);
}

function run(command, args, capture = false) {
  const p = spawnSync(command, args, {
    // Only npm requires cmd.exe on Windows. All arguments are fixed here.
    shell: process.platform === "win32" && command === "npm",
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });
  if (p.error) throw p.error;
  if (p.status !== 0) {
    if (p.stdout) console.error(p.stdout);
    process.exit(p.status ?? 1);
  }
  return p.stdout;
}

const lock = createHash("sha256").update(readFileSync("package-lock.json")).digest("hex");
const stamp = "node_modules/.upi-lock";
const config = "dist/server/wrangler.json";
const install = !existsSync(stamp) || readFileSync(stamp, "utf8") !== lock ||
  !existsSync("node_modules/wrangler/bin/wrangler.js");
if (install) run("npm", ["ci"]);
if (install || !existsSync(config)) run("npm", ["run", "build"]);
if (install) writeFileSync(stamp, lock);

const d1 = [
  "--import", "./scripts/sites-env.mjs", "./node_modules/wrangler/bin/wrangler.js",
  "d1", "execute", "DB", "--local", "--config", config, "--persist-to", ".wrangler/state",
];
const schema = JSON.parse(run(process.execPath, [
  ...d1, "--json", "--command", "SELECT name FROM sqlite_master WHERE type='table'",
], true));
const tables = new Set(schema[0].results.map(({ name }) => name));
const migrations = [
  ["drizzle/0000_flippant_senator_kelly.sql", ["screens"]],
  ["drizzle/0001_third_the_hand.sql", ["guard_rooms", "guard_seats", "guard_audit"]],
];
for (const [file, names] of migrations) {
  if (names.every(name => tables.has(name))) continue;
  if (names.some(name => tables.has(name))) {
    throw new Error("Incomplete local schema for " + file + ". Check .wrangler/state before retrying.");
  }
  run(process.execPath, [...d1, "--file", file]);
}
console.log("UPI Guard is ready for local simulation. Sign-in here uses a test identity.");
if (!process.argv.includes("--prepare-only")) {
  run(process.execPath, ["./scripts/run-framework.mjs", "dev", "--hostname", "127.0.0.1"]);
}
