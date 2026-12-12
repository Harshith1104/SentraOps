import { randomUUID } from "node:crypto";
import { env } from "../../../packages/config/env.js";
import { DurableJobs, Orgs } from "./db.js";
import { aiQueue, duplicate, hash, logger, queue } from "./runtime.js";

export const durableJobsEnabled = env.DURABLE_JOBS === "true" || env.PUBLIC_DEMO_ONLY === "true";
const namespace = env.QUEUE_PREFIX;
const dispatchInterval = 15000;
const leaseMs = 90000;
const receiptMs = 3600000;
const queues = { operations: queue, ai: aiQueue };
type Lane = keyof typeof queues;
type Data = Record<string, unknown> & { orgId: string };
type Ref = {
  orgId: string;
  _id: string;
  attempts: number;
  queue: Lane;
  readyAt: Date;
  priority?: number;
};
type Handler = (kind: string, data: Data, attempt: number) => Promise<unknown>;
type FailureHandler = (kind: string, data: Data, error?: unknown) => Promise<void>;
const key = (orgId: string, lane: Lane, jobId: string) =>
  hash(JSON.stringify([namespace, orgId, lane, jobId]));

export function durableReceipt(orgId: string, jobId: string) {
  return DurableJobs.findOne({ _id: key(orgId, "operations", jobId), orgId, namespace })
    .select("state observedAt createdAt")
    .lean();
}

async function publish(work: Ref, now: Date) {
  const reserved = await DurableJobs.updateOne(
    {
      _id: work._id,
      orgId: work.orgId,
      namespace,
      attempts: work.attempts,
      state: { $in: ["queued", "running"] },
      dispatchAt: { $lte: now },
    },
    { $set: { dispatchAt: new Date(now.getTime() + dispatchInterval) } },
  );
  if (!reserved.modifiedCount) return;
  try {
    await queues[work.queue].add(
      "durable",
      { orgId: work.orgId, workId: work._id, generation: work.attempts },
      {
        jobId: work._id + "-" + work.attempts,
        delay: Math.max(0, work.readyAt.getTime() - Date.now()),
        priority: work.priority,
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  } catch {
    logger.warn({ workId: work._id }, "Durable job publication deferred");
  }
}

export async function enqueueWork(
  kind: string,
  { orgId, ...payload }: Data,
  options: {
    jobId?: string;
    lane?: Lane;
    attempts?: number;
    delay?: number;
    priority?: number;
    retryMs?: number;
    observedAt?: string;
  } = {},
) {
  const lane = options.lane ?? "operations";
  const jobId = options.jobId ?? randomUUID();
  if (!durableJobsEnabled) {
    await queues[lane].add(
      kind,
      { orgId, ...payload },
      {
        jobId,
        ...(options.attempts === undefined ? {} : { attempts: options.attempts }),
        ...(options.delay === undefined ? {} : { delay: options.delay }),
        ...(options.priority === undefined ? {} : { priority: options.priority }),
        ...(options.retryMs ? { backoff: { type: "fixed", delay: options.retryMs } } : {}),
      },
    );
    return jobId;
  }

  const _id = key(orgId, lane, jobId);
  const now = new Date();
  const readyAt = new Date(now.getTime() + (options.delay ?? 0));
  const ref = { _id, orgId, queue: lane, attempts: 0, readyAt, priority: options.priority };
  try {
    await DurableJobs.updateOne(
      { _id, orgId, namespace },
      {
        $setOnInsert: {
          ...ref,
          namespace,
          kind,
          // Keep the payload's JSON wire shape when MongoDB stores optional fields.
          payload: JSON.parse(JSON.stringify(payload)),
          state: "queued",
          maxAttempts: options.attempts ?? 4,
          retryMs: options.retryMs ?? 1000,
          dispatchAt: now,
          createdAt: now,
          updatedAt: now,
          observedAt: options.observedAt,
        },
      },
      { upsert: true, timestamps: false, writeConcern: { w: "majority" } },
    );
  } catch (error) {
    if (!duplicate(error) || !(await DurableJobs.exists({ _id, orgId, namespace }))) throw error;
  }
  // Once the record is durable, failures to publish are handled by reconciliation.
  await publish(ref, now).catch(() =>
    logger.warn({ workId: _id }, "Durable job dispatch deferred"),
  );
  return jobId;
}

export async function reconcileDurableJobs(orgId: string, now = new Date()) {
  const ready = await DurableJobs.find({
    orgId,
    namespace,
    state: { $in: ["queued", "running"] },
    dispatchAt: { $lte: now },
  })
    .sort({ dispatchAt: 1 })
    .select("_id orgId attempts queue priority readyAt")
    .limit(16)
    .lean();
  for (const work of ready) await publish(work, now);
}

export async function runDurableJob(
  orgId: string,
  _id: string,
  generation: number,
  lane: Lane,
  handle: Handler,
  fail: FailureHandler,
) {
  const now = new Date();
  const deadline = () => new Date(Date.now() + leaseMs);
  const lease = deadline();
  const scope = { _id, orgId, namespace, queue: lane };
  const work = await DurableJobs.findOneAndUpdate(
    {
      ...scope,
      attempts: generation,
      readyAt: { $lte: now },
      $or: [{ state: "queued" }, { state: "running", leaseUntil: { $lte: now } }],
    },
    { $inc: { attempts: 1 }, $set: { state: "running", leaseUntil: lease, dispatchAt: lease } },
    { returnDocument: "after", writeConcern: { w: "majority" } },
  ).lean();
  if (!work) return;

  const owned = { ...scope, attempts: work.attempts, state: "running" as const };
  const heartbeat = setInterval(() => {
    const until = deadline();
    void DurableJobs.updateOne(owned, { $set: { leaseUntil: until, dispatchAt: until } }).catch(
      () => logger.warn({ workId: _id }, "Durable job lease renewal failed"),
    );
  }, 20000);
  const finish = (state: "stored" | "failed") =>
    DurableJobs.updateOne(
      owned,
      {
        $set: { state, expiresAt: new Date(Date.now() + receiptMs) },
        $unset: { payload: 1, leaseUntil: 1 },
      },
      { writeConcern: { w: "majority" } },
    );

  try {
    const workspace = await Orgs.exists({
      _id: orgId,
      ...(env.PUBLIC_DEMO_ONLY === "true"
        ? {
            demo: true,
            publicDemoExpiresAt: { $gt: new Date() },
          }
        : {}),
    });
    if (!workspace || !work.payload) {
      await finish("failed");
      return;
    }
    const data = { ...work.payload, orgId };
    try {
      if (work.attempts > work.maxAttempts)
        throw new Error("Durable job interrupted at retry limit");
      await handle(work.kind, data, work.attempts);
    } catch (error) {
      logger.warn(
        {
          workId: _id,
          kind: work.kind,
          attempt: work.attempts,
          errorType: error instanceof Error ? error.name : "UnknownError",
        },
        "Durable job attempt failed",
      );
      if (work.attempts >= work.maxAttempts) {
        await fail(work.kind, data, error);
        await finish("failed");
      } else {
        const retry = new Date(Date.now() + work.retryMs * 2 ** (work.attempts - 1));
        await DurableJobs.updateOne(owned, {
          $set: { state: "queued", readyAt: retry, dispatchAt: retry },
          $unset: { leaseUntil: 1 },
        });
      }
      return;
    }
    await finish("stored");
  } finally {
    clearInterval(heartbeat);
  }
}
