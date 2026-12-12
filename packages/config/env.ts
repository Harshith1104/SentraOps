import { config as dotenv } from "dotenv";
import { randomBytes } from "node:crypto";
import { z } from "zod";

dotenv({ quiet: true });
const stage = process.env.NODE_ENV ?? "development";
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).default(4000),
  WORKER_PORT: z.coerce.number().int().min(1).default(4001),
  WEB_ORIGINS: z.string().default("http://127.0.0.1:5173,http://localhost:5173"),
  MONGO_URL: z.string().default("mongodb://127.0.0.1:27017/sentraops"),
  MONGO_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(20),
  REDIS_URL: z.string().default("redis://127.0.0.1:6379"),
  JWT_SECRET: z.string().min(32),
  AI_URL: z.url().default("http://127.0.0.1:8000"),
  AI_SHARED_SECRET: z.string().min(20).default("sentraops-loopback-development-only"),
  AI_PROVIDER: z
    .enum(["deterministic", "openai-compatible", "gemini", "ollama"])
    .default("deterministic"),
  AI_TIMEOUT_SECONDS: z.preprocess(
    (value) => value || undefined,
    z.coerce.number().int().min(5).max(120).optional(),
  ),
  AI_WORKSPACE_LIVE_REQUESTS_PER_HOUR: z.coerce.number().int().min(1).max(600).default(60),
  LOCAL_EMBEDDING_MODEL: z
    .string()
    .regex(/^[\w./:-]{1,100}$/)
    .optional()
    .or(z.literal("")),
  LOCAL_RETRIEVAL_MODE: z.enum(["hybrid", "semantic"]).default("semantic"),
  DEMO_ENABLED: z.enum(["true", "false"]).default(stage === "production" ? "false" : "true"),
  PUBLIC_DEMO_ONLY: z.enum(["true", "false"]).default("false"),
  DURABLE_JOBS: z.enum(["true", "false"]).default("false"),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(4),
  QUEUE_PREFIX: z
    .string()
    .regex(/^[a-zA-Z0-9_-]+$/)
    .default("sentraops"),
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(1).max(2).default(1),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default("SentraOps <sentraops@example.invalid>"),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  GITHUB_CALLBACK_URL: z.preprocess((value) => value || undefined, z.url().optional()),
  WEBHOOK_ENCRYPTION_SECRET: z.preprocess(
    (value) => value || undefined,
    z.string().min(32).optional(),
  ),
});
export const env = schema.parse({
  ...process.env,
  NODE_ENV: stage,
  JWT_SECRET:
    process.env.JWT_SECRET ??
    (stage !== "production" ? randomBytes(48).toString("hex") : undefined),
});
export const origins = env.WEB_ORIGINS.split(",").map((value) => value.trim());
const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
const nativeLoopback = loopback.has(env.HOST) && env.TRUST_PROXY === "false";
if (
  env.PUBLIC_DEMO_ONLY === "true" &&
  (env.AI_PROVIDER !== "deterministic" ||
    env.DEMO_ENABLED !== "true" ||
    Boolean(env.LOCAL_EMBEDDING_MODEL) ||
    Boolean(process.env.EMBEDDING_MODEL?.trim()))
)
  throw new Error(
    "A dedicated public demo requires demo mode, deterministic investigations and local indexing.",
  );
if (stage === "production") {
  const secrets = [env.JWT_SECRET, env.AI_SHARED_SECRET, env.WEBHOOK_ENCRYPTION_SECRET].filter(
    (value): value is string => value !== undefined,
  );
  if (
    new Set(secrets).size !== secrets.length ||
    secrets.some((value) => /^(replace-|sentraops-)/.test(value))
  )
    throw new Error("Set independent production secrets.");
  if (
    origins.some((origin) => {
      const parsed = URL.parse(origin);
      return (
        parsed?.origin !== origin ||
        (parsed.protocol !== "https:" &&
          !(nativeLoopback && parsed.protocol === "http:" && loopback.has(parsed.hostname)))
      );
    })
  )
    throw new Error("Set WEB_ORIGINS to exact HTTPS origins for production.");
}
export const isProduction = stage === "production";
export const secureSessionCookie =
  isProduction &&
  !(nativeLoopback && origins.every((origin) => URL.parse(origin)?.protocol === "http:"));
export const aiTimeoutMs =
  ((env.AI_TIMEOUT_SECONDS ?? (env.AI_PROVIDER === "ollama" ? 75 : 22)) + 10) * 1000;
