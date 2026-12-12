import { randomUUID } from "node:crypto";
import { createConnection, createServer, type Socket } from "node:net";
import mongoose from "mongoose";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

const namespace = "sentra-recovery-" + randomUUID();
const database = namespace.replaceAll("-", "_");
const upstream = new URL(process.env.REDIS_URL ?? "redis://127.0.0.1:6379");
if (upstream.protocol !== "redis:" || !["127.0.0.1", "localhost"].includes(upstream.hostname))
  throw new Error("Queue-loss tests require a disposable loopback Redis namespace.");
const mongo = new URL(process.env.MONGO_URL ?? "mongodb://127.0.0.1:27017/sentraops");
if (!["127.0.0.1", "localhost"].includes(mongo.hostname))
  throw new Error("Queue-loss tests require a disposable loopback database.");

let paused = false;
const sockets = new Set<Socket>();
const proxy = createServer((client) => {
  if (paused) {
    client.destroy();
    return;
  }
  const server = createConnection(Number(upstream.port || 6379), upstream.hostname);
  for (const [socket, peer] of [
    [client, server],
    [server, client],
  ] as const) {
    sockets.add(socket);
    socket.on("error", () => peer.destroy());
    socket.on("close", () => {
      sockets.delete(socket);
      peer.destroy();
    });
  }
  client.pipe(server).pipe(client);
});
let jobs: typeof import("../../apps/api/src/durable-jobs.js");
let db: typeof import("../../apps/api/src/db.js");
let runtime: typeof import("../../apps/api/src/runtime.js");

beforeAll(async () => {
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  const address = proxy.address();
  if (!address || typeof address === "string") throw new Error("Fixture proxy unavailable.");
  vi.stubEnv("REDIS_URL", "redis://127.0.0.1:" + address.port);
  vi.stubEnv("QUEUE_PREFIX", namespace);
  vi.stubEnv("PUBLIC_DEMO_ONLY", "true");
  vi.stubEnv("DEMO_ENABLED", "true");
  vi.stubEnv("AI_PROVIDER", "deterministic");
  jobs = await import("../../apps/api/src/durable-jobs.js");
  db = await import("../../apps/api/src/db.js");
  runtime = await import("../../apps/api/src/runtime.js");
  await mongoose.connect(mongo.href, { dbName: database });
  await db.DurableJobs.init();
  await runtime.queue.waitUntilReady();
});

afterAll(async () => {
  paused = false;
  try {
    if (runtime) {
      await runtime.queue.obliterate({ force: true });
      await runtime.aiQueue.obliterate({ force: true });
    }
    if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
  } finally {
    await runtime?.closeRuntime();
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => proxy.close(() => resolve()));
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  }
});

const fresh = () => new Date(Date.now() + 600000);
const past = () => new Date(Date.now() - 1000);
function barrier() {
  let done!: () => void;
  const promise = new Promise<void>((resolve) => {
    done = resolve;
  });
  return { promise, resolve: done };
}
async function workspace(publicDemoExpiresAt = fresh()) {
  return (
    await db.Orgs.create({
      name: "Simulated queue fixture",
      ownerId: randomUUID(),
      demo: true,
      publicDemoExpiresAt,
    })
  )._id;
}
async function record(orgId: string) {
  const row = await db.DurableJobs.findOne({ orgId, namespace }).orFail().lean();
  return row;
}
async function due(orgId: string) {
  await db.DurableJobs.updateMany(
    { orgId, namespace },
    { $set: { dispatchAt: past(), readyAt: past() } },
  );
}
const never = async () => {
  throw new Error("Unexpected terminal failure");
};

test("accepts a job during a failed publication and dispatches it after Redis reconnects", async () => {
  const orgId = await workspace();
  try {
    paused = true;
    for (const socket of sockets) socket.destroy();
    await jobs.enqueueWork(
      "telemetry",
      { orgId, payload: "simulated", optional: undefined },
      { jobId: "receipt" },
    );
    expect((await jobs.durableReceipt(orgId, "receipt"))?.state).toBe("queued");
  } finally {
    paused = false;
  }
  await vi.waitFor(async () => expect(await runtime.redisPing()).toBe("PONG"), { timeout: 8000 });
  await due(orgId);
  await jobs.reconcileDurableJobs(orgId);
  const row = await record(orgId);
  expect(await runtime.queue.getJob(row._id + "-0")).toBeDefined();
  const handle = vi.fn(async () => {});
  await jobs.runDurableJob(orgId, row._id, 0, "operations", handle, never);
  expect(handle).toHaveBeenCalledExactlyOnceWith("telemetry", { orgId, payload: "simulated" }, 1);
  expect((await record(orgId)).state).toBe("stored");
});

test("restores an accepted job after queue state loss and concurrent reconciliation", async () => {
  const orgId = await workspace();
  const foreign = await workspace();
  await jobs.enqueueWork("telemetry", { orgId, payload: "simulated" }, { jobId: "same" });
  await jobs.enqueueWork("telemetry", { orgId: foreign, payload: "separate" }, { jobId: "same" });
  const row = await record(orgId);
  await runtime.queue.obliterate({ force: true });
  expect(await runtime.queue.getJob(row._id + "-0")).toBeUndefined();
  await due(orgId);
  await Promise.all([jobs.reconcileDurableJobs(orgId), jobs.reconcileDurableJobs(orgId)]);
  expect(await runtime.queue.count()).toBe(1);
  const handle = vi.fn(async () => {});
  await jobs.runDurableJob(foreign, row._id, 0, "operations", handle, never);
  await jobs.runDurableJob(orgId, row._id, 0, "ai", handle, never);
  await Promise.all([
    jobs.runDurableJob(orgId, row._id, 0, "operations", handle, never),
    jobs.runDurableJob(orgId, row._id, 0, "operations", handle, never),
  ]);
  expect(handle).toHaveBeenCalledExactlyOnceWith("telemetry", { orgId, payload: "simulated" }, 1);
  await runtime.queue.obliterate({ force: true });
  await due(orgId);
  await jobs.reconcileDurableJobs(orgId);
  expect(await runtime.queue.count()).toBe(0);
  expect((await record(foreign)).state).toBe("queued");
});

test("recovers an interrupted lease and fences completion from the old worker", async () => {
  const orgId = await workspace();
  await jobs.enqueueWork("investigate", { orgId }, { lane: "ai", attempts: 2 });
  const row = await record(orgId);
  const release = barrier();
  const started = barrier();
  const stale = jobs.runDurableJob(
    orgId,
    row._id,
    0,
    "ai",
    async () => {
      started.resolve();
      await release.promise;
    },
    never,
  );
  await started.promise;
  try {
    const handle = vi.fn(async () => {});
    await jobs.runDurableJob(orgId, row._id, 1, "ai", handle, never);
    expect(handle).not.toHaveBeenCalled();
    await db.DurableJobs.updateOne(
      { orgId, _id: row._id },
      { $set: { leaseUntil: past(), dispatchAt: past() } },
    );
    await runtime.aiQueue.obliterate({ force: true });
    await jobs.reconcileDurableJobs(orgId);
    expect(await runtime.aiQueue.getJob(row._id + "-1")).toBeDefined();
    await jobs.runDurableJob(orgId, row._id, 1, "ai", handle, never);
    expect(handle).toHaveBeenCalledExactlyOnceWith("investigate", { orgId }, 2);
  } finally {
    release.resolve();
    await stale;
  }
  expect(await record(orgId)).toMatchObject({ state: "stored", attempts: 2 });
});

test("records exhausted retries and does not regenerate the terminal work", async () => {
  const orgId = await workspace();
  await jobs.enqueueWork("telemetry", { orgId }, { attempts: 2 });
  const row = await record(orgId);
  const handle = vi.fn(async () => {
    throw new Error("Simulated handler failure");
  });
  const fail = vi.fn(async () => {});
  await jobs.runDurableJob(orgId, row._id, 0, "operations", handle, fail);
  expect((await record(orgId)).state).toBe("queued");
  await due(orgId);
  await jobs.runDurableJob(orgId, row._id, 1, "operations", handle, fail);
  await due(orgId);
  await jobs.reconcileDurableJobs(orgId);
  await jobs.runDurableJob(orgId, row._id, 2, "operations", handle, fail);
  expect(handle).toHaveBeenCalledTimes(2);
  expect(fail).toHaveBeenCalledOnce();
  expect(await record(orgId)).toMatchObject({ state: "failed", attempts: 2 });
});

test("does not execute accepted work after the guest expires", async () => {
  const orgId = await workspace(past());
  await jobs.enqueueWork("remediate", { orgId });
  const row = await record(orgId);
  const handle = vi.fn(async () => {});
  await jobs.runDurableJob(orgId, row._id, 0, "operations", handle, never);
  expect(handle).not.toHaveBeenCalled();
  expect((await record(orgId)).state).toBe("failed");
});
