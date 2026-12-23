import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { runtimeConfig } from "../api/config";

const project = JSON.parse(readFileSync("vercel.json", "utf8"));
const local = {
  DATABASE_URL: "postgresql://localhost/test",
  JWT_SECRET: "j".repeat(32),
  PRESENTER_KEY: "p".repeat(24),
  ML_KEY: "m".repeat(32),
};

test("only the dashboard and API container is publicly routed", () => {
  assert.deepEqual(Object.keys(project.services).sort(), ["app", "ml"]);
  assert.deepEqual(project.rewrites, [
    { source: "/(.*)", destination: { service: "app" } },
  ]);
  for (const { root, runtime, entrypoint } of Object.values(
    project.services,
  ) as {
    root: string;
    runtime: string;
    entrypoint: string;
  }[]) {
    assert.equal(runtime, "container");
    assert.equal(entrypoint, "Dockerfile.vercel");
    const image = readFileSync(root + "/" + entrypoint, "utf8");
    assert.match(image, /ENV SENTRIX_HOSTED=1 PORT=80/);
    assert.doesNotMatch(image, /ML_SERVICE_URL/);
  }
});

test("the version 3 reference is not discovered as a separate application", () => {
  for (const file of [
    "package.json",
    "package-lock.json",
    "next.config.ts",
    "vite.config.ts",
  ]) {
    assert.equal(existsSync("published-platform/" + file), false);
  }
});

test("the app requires its binding and managed Redis on Vercel", () => {
  const { app, ml } = project.services;
  assert.equal(ml.bindings, undefined);
  assert.deepEqual(app.bindings, [
    { type: "service", service: "ml", format: "url", env: "ML_SERVICE_URL" },
  ]);
  const base = { ...local, VERCEL: "1", ML_URL: "http://ml:8010" };
  assert.throws(() => runtimeConfig(base), /ML_SERVICE_URL/);
  // A test fixture only. Never assign a binding in process.env.
  const bound = { ...base, [app.bindings[0].env]: "https://ml.example/test" };
  assert.throws(() => runtimeConfig(bound), /REDIS_URL/);
  const config = runtimeConfig({
    ...bound,
    REDIS_URL: "rediss://redis.example:6379",
  });
  assert.equal(config.mlBase, "https://ml.example/test/");
  assert.equal(config.PORT, 80);
  assert.equal(config.BIND, "0.0.0.0");
});

test("Docker Compose and native development retain local endpoints", () => {
  assert.equal(runtimeConfig(local).mlBase, "http://127.0.0.1:8010/");
  assert.equal(runtimeConfig(local).PORT, 8000);
  assert.equal(
    runtimeConfig({ ...local, ML_URL: "http://ml:8010" }).mlBase,
    "http://ml:8010/",
  );
});
