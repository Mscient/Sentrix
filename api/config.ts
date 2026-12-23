import { z } from "zod";
import { fileURLToPath } from "node:url";

const url = z.url({ protocol: /^https?$/ });
const redis = z.url({ protocol: /^rediss?$/ });

// Read only when starting the server. Vercel injects the private URL into
// the calling service. Compose and native development use ML_URL instead.
export function runtimeConfig(source: NodeJS.ProcessEnv) {
  const hosted = source.SENTRIX_HOSTED === "1" || source.VERCEL === "1";
  const config = z
    .object({
      DATABASE_URL: z.string().startsWith("postgresql://"),
      JWT_SECRET: z.string().min(32),
      PRESENTER_KEY: z.string().min(24),
      ML_KEY: z.string().min(32),
      ML_SERVICE_URL: hosted ? url : url.optional(),
      REDIS_URL: hosted ? redis : redis.optional(),
      REDIS_HOST: z.string().default("127.0.0.1"),
      REDIS_PORT: z.coerce.number().default(6379),
      PORT: z.coerce.number().default(hosted ? 80 : 8000),
      BIND: z.string().default(hosted ? "0.0.0.0" : "127.0.0.1"),
    })
    .parse(source);
  const base =
    config.ML_SERVICE_URL ??
    url.parse(source.ML_URL ?? "http://127.0.0.1:8010");
  return { ...config, hosted, mlBase: base.replace(/\/+$/, "") + "/" };
}

// The Supabase pooler uses a provider CA. Keep the trust scoped to this
// database connection and verify both the certificate and the hostname.
export function databaseConnectionString(connectionString: string) {
  const connection = new URL(connectionString);
  if (!connection.hostname.endsWith(".pooler.supabase.com"))
    return connectionString;
  connection.searchParams.delete("uselibpqcompat");
  connection.searchParams.set("sslmode", "verify-full");
  connection.searchParams.set(
    "sslrootcert",
    fileURLToPath(new URL("./certs/supabase-root-2021.crt", import.meta.url)),
  );
  return connection.toString();
}
