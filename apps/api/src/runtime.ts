import { createHash, randomBytes } from "node:crypto";
import type { RequestHandler } from "express";
import { Redis } from "ioredis";
import { Queue } from "bullmq";
import pino from "pino";
import { z } from "zod";
import { env } from "../../../packages/config/env.js";
import { Audit, Members, Notifications, Users } from "./db.js";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: ["req.headers.authorization", "req.headers.cookie", "res.headers.set-cookie"],
});
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const secret = () => randomBytes(32).toString("base64url");
export const duplicate = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === 11000;
export function esc(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
export const redactText = (value: string) =>
  value
    .replace(
      /((?:password|api[_ -]?key|secret|token|cookie|authorization)["']?\s*[:=]\s*)("(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'|(?:(?:basic|bearer)\s+)?[^\s,;"']+)/gi,
      (_match, label: string, credential: string) => {
        const quote = /^["']/.exec(credential)?.[0] ?? "";
        return label + quote + "[REDACTED]" + quote;
      },
    )
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(
      /\b(?:sk-[A-Za-z0-9_-]{12,}|gh[oprsu]_[A-Za-z0-9_]{10,}|github_pat_[A-Za-z0-9_]{10,}|so_[A-Za-z0-9_-]{12,}|AKIA[A-Z0-9]{16})\b/g,
      "[REDACTED]",
    );
export const redisConnection = (worker = false) =>
  new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: worker ? null : 1,
    connectTimeout: 3000,
    enableOfflineQueue: worker,
    retryStrategy: (attempt) => Math.min(200 * attempt, 3000),
  });
export const channel = env.QUEUE_PREFIX + ":events";
const redis = redisConnection();
redis.on("error", (err) => logger.warn({ error: err.message }, "Redis unavailable"));
export const queue = new Queue(env.QUEUE_PREFIX + "-operations", {
  connection: redis,
  defaultJobOptions: {
    attempts: 4,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: { age: 3600, count: 1000 },
    removeOnFail: { age: 604800, count: 2000 },
  },
});
queue.on("error", (error) => logger.warn({ error: error.message }, "Queue error"));
export const aiQueue = new Queue(env.QUEUE_PREFIX + "-ai", {
  connection: redis,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: { age: 3600, count: 1000 },
    removeOnFail: { age: 604800, count: 2000 },
  },
});
aiQueue.on("error", (error) => logger.warn({ error: error.message }, "AI queue error"));
export const eventSchema = z.object({
  orgId: z.uuid(),
  topic: z.enum(["telemetry", "incidents", "knowledge", "notifications", "settings"]),
});
export async function broadcast(orgId: string, topic: z.infer<typeof eventSchema>["topic"]) {
  try {
    await redis.publish(channel, JSON.stringify({ orgId, topic }));
  } catch {
    logger.warn({ orgId, topic }, "Live update unavailable");
  }
}
export async function notify(
  orgId: string,
  title: string,
  dedupe: string,
  incidentId?: string,
  userId?: string,
) {
  const memberships = await Members.find({
    orgId,
    ...(userId ? { userId } : { role: { $in: ["owner", "admin", "engineer"] } }),
  })
    .limit(250)
    .lean();
  const recipients = await Users.find({
    _id: { $in: memberships.map((entry) => entry.userId) },
    notifications: true,
  })
    .select("_id")
    .lean();
  if (!recipients.length) return;
  await Notifications.bulkWrite(
    recipients.map(({ _id }) => ({
      updateOne: {
        filter: { orgId, userId: _id, dedupe },
        update: { $setOnInsert: { title, incidentId } },
        upsert: true,
      },
    })),
  );
  await broadcast(orgId, "notifications");
}
export const audit = (
  orgId: string,
  action: string,
  detail: string,
  actorId?: string,
  targetId?: string,
) => Audit.create({ orgId, action, detail, actorId, targetId });
export const redisPing = () => redis.ping();
export async function enforceQuota(
  namespace: string,
  subject: string,
  limit: number,
  windowSeconds = 60,
) {
  const key = env.QUEUE_PREFIX + ":quota:" + namespace + ":" + hash(subject);
  const used = await redis.eval(
    "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]); end; return n",
    1,
    key,
    windowSeconds,
  );
  if (Number(used) > limit) throw new HttpError(429, "Quota exceeded. Try again shortly.");
}
export async function closeRuntime() {
  await aiQueue.close();
  await queue.close();
  redis.disconnect();
}

export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new HttpError(
      400,
      (first.path.length ? first.path.join(".") + ": " : "") + first.message,
    );
  }
  return result.data;
}
export async function findOr404<T>(
  promise: PromiseLike<T | null>,
  message = "Record not found.",
): Promise<T> {
  const result = await promise;
  if (!result) throw new HttpError(404, message);
  return result;
}
export const noContent: RequestHandler = (_req, res) => {
  res.sendStatus(204);
};
