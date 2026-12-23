import { z } from "zod";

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
