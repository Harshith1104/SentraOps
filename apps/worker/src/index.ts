import { Worker, type Job } from "bullmq";
import { createServer } from "node:http";
import mongoose from "mongoose";
import { z } from "zod";
import { env } from "../../../packages/config/env.js";
import { id, telemetryBatch } from "../../../packages/shared/contracts.js";
import {
  connectDb,
  disconnectDb,
  Documents,
  Incidents,
  Investigations,
  Objectives,
  Orgs,
  Remediations,
} from "../../api/src/db.js";
import {
  durableJobsEnabled,
  reconcileDurableJobs,
  runDurableJob,
} from "../../api/src/durable-jobs.js";
import { investigate } from "../../api/src/agent.js";
import { tickDemo } from "../../api/src/demo.js";
import { purgeExpiredPublicDemos } from "../../api/src/demo-retention.js";
import { detect } from "../../api/src/detection.js";
import { indexDocument, InvestigationProviderError } from "../../api/src/knowledge.js";
import {
  broadcast,
  closeRuntime,
  logger,
  notify,
  queue,
  redisConnection,
  redisPing,
} from "../../api/src/runtime.js";
import { enqueueReport, generateReport } from "../../api/src/reports.js";
import { checkReliability } from "../../api/src/reliability.js";
import {
  executeRemediation,
  failRemediation,
  reconcileRemediations,
  verifyRemediation,
} from "../../api/src/remediations.js";
import { storeTelemetry } from "../../api/src/telemetry.js";

await connectDb();
const scope = z.object({ orgId: id });
const connection = redisConnection(true);
connection.on("error", (error) => logger.warn({ error: error.message }, "Worker connection lost"));
const delivery = scope.extend({
  workId: z.string().regex(/^[a-f0-9]{64}$/),
  generation: z.number().int().nonnegative(),
});
async function tick(tickId: string | undefined) {
  if (env.PUBLIC_DEMO_ONLY === "true") await purgeExpiredPublicDemos();
  const cutoff = new Date(Date.now() - 3600000);
  const orgs = await Orgs.find(
    env.PUBLIC_DEMO_ONLY === "true"
      ? { demo: true, publicDemoExpiresAt: { $gt: new Date() } }
      : { $or: [{ demo: false }, { demo: true, createdAt: { $gte: cutoff } }] },
  )
    .select("_id")
    .lean();
  const alertWorkspaces = new Set(
    await Objectives.distinct("orgId", {
      orgId: { $in: orgs.map((org) => org._id) },
      alertsEnabled: true,
    }),
  );
  const recoveryWorkspaces = new Set(
    await Remediations.distinct("orgId", {
      orgId: { $in: orgs.map((org) => org._id) },
      active: true,
    }),
  );
  for (const org of orgs) {
    await queue.add("detect", { orgId: org._id }, { jobId: "scheduled-" + org._id + "-" + tickId });
    if (alertWorkspaces.has(org._id))
      await queue.add(
        "reliability",
        { orgId: org._id },
        {
          jobId: "reliability-" + org._id + "-" + tickId,
          priority: 10,
        },
      );
    if (recoveryWorkspaces.has(org._id))
      await queue.add(
        "reconcile-remediations",
        { orgId: org._id },
        {
          jobId: "reconcile-remediations-" + org._id + "-" + tickId,
          priority: 5,
        },
      );
    const pending = await Incidents.find({ orgId: org._id, reportState: "pending" })
      .limit(25)
      .select("_id")
      .lean();
    for (const incident of pending) await enqueueReport(org._id, incident._id);
  }
  await tickDemo();
}

async function processOperation(
  kind: string,
  data: Record<string, unknown> & { orgId: string },
  attempt: number,
  durable = false,
) {
  const { orgId } = data;
  switch (kind) {
    case "telemetry": {
      const { appId, events } = telemetryBatch.extend({ appId: id, orgId: id }).parse(data);
      await storeTelemetry(orgId, appId, events, !durable);
      if (durable) {
        const serviceIds = [...new Set(events.map((event) => event.serviceId))];
        await detect(orgId, serviceIds);
      }
      break;
    }
    case "detect": {
      const { serviceIds } = scope
        .extend({ serviceIds: z.array(id).max(500).optional() })
        .parse(data);
      await detect(orgId, serviceIds);
      break;
    }
    case "index": {
      const { documentId, version } = scope
        .extend({ documentId: id, version: z.number().int().positive() })
        .parse(data);
      await indexDocument(orgId, documentId, version);
      break;
    }
    case "reliability":
      await checkReliability(orgId);
      break;
    case "remediate":
    case "verify-remediation": {
      const { remediationId } = scope.extend({ remediationId: id }).parse(data);
      if (kind === "remediate") await executeRemediation(orgId, remediationId);
      else await verifyRemediation(orgId, remediationId);
      break;
    }
    case "reconcile-remediations":
      await reconcileRemediations(orgId);
      break;
    case "investigate": {
      const { investigationId } = scope.extend({ investigationId: id }).parse(data);
      await investigate(orgId, investigationId, attempt);
      break;
    }
    case "notify": {
      const notice = scope
        .extend({
          title: z.string().max(300),
          dedupe: z.string().max(130),
          incidentId: id.optional(),
          userId: id.optional(),
        })
        .parse(data);
      await notify(orgId, notice.title, notice.dedupe, notice.incidentId, notice.userId);
      break;
    }
    case "report": {
      const { incidentId } = scope.extend({ incidentId: id }).parse(data);
      await generateReport(orgId, incidentId);
      break;
    }
    default:
      throw new Error("Unknown job type: " + kind);
  }
}

async function processInvestigation(kind: string, data: unknown, attempt: number) {
  if (kind !== "investigate") throw new Error("Unknown AI job type");
  const { orgId, investigationId } = scope.extend({ investigationId: id }).parse(data);
  await investigate(orgId, investigationId, attempt);
}

async function activeWorkspace(orgId: string) {
  return (
    env.PUBLIC_DEMO_ONLY !== "true" ||
    !!(await Orgs.exists({ _id: orgId, demo: true, publicDemoExpiresAt: { $gt: new Date() } }))
  );
}

const worker = new Worker(
  env.QUEUE_PREFIX + "-operations",
  async (job) => {
    if (job.name === "tick") {
      await tick(job.id?.split(":").at(-1));
      return;
    }
    if (job.name === "durable") {
      const { orgId, workId, generation } = delivery.parse(job.data);
      await runDurableJob(
        orgId,
        workId,
        generation,
        "operations",
        (kind, data, attempt) => processOperation(kind, data, attempt, true),
        recordTerminalFailure,
      );
      return;
    }
    const { orgId } = scope.parse(job.data);
    if (await activeWorkspace(orgId))
      await processOperation(job.name, { ...job.data, orgId }, job.attemptsMade + 1);
  },
  { connection, concurrency: env.WORKER_CONCURRENCY, lockDuration: 60000 },
);
const aiWorker = new Worker(
  env.QUEUE_PREFIX + "-ai",
  async (job) => {
    if (job.name === "durable") {
      const { orgId, workId, generation } = delivery.parse(job.data);
      await runDurableJob(
        orgId,
        workId,
        generation,
        "ai",
        processInvestigation,
        recordTerminalFailure,
      );
      return;
    }
    const { orgId } = scope.parse(job.data);
    if (await activeWorkspace(orgId))
      await processInvestigation(job.name, job.data, job.attemptsMade + 1);
  },
  { connection, concurrency: 1, lockDuration: 60000 },
);
aiWorker.on("error", (error) => logger.error({ error: error.message }, "AI worker error"));
worker.on("error", (error) => logger.error({ error: error.message }, "Worker error"));
function recordFailure(job: Job | undefined, error: Error) {
  if (!job) return;
  logger.warn(
    { id: job.id, kind: job.name, attempt: job.attemptsMade, error: error.message },
    "Job failed",
  );
  if (job.attemptsMade < (job.opts.attempts ?? 1)) return;
  void recordTerminalFailure(job.name, job.data, error).catch(() =>
    logger.warn("Could not record terminal job state"),
  );
}
async function recordTerminalFailure(kind: string, data: unknown, error?: unknown) {
  const { orgId } = scope.parse(data);
  if (kind === "investigate") {
    const { investigationId } = scope.extend({ investigationId: id }).parse(data);
    const failure =
      error instanceof InvestigationProviderError
        ? error.failure
        : error instanceof Error && error.name === "TimeoutError"
          ? "provider_timeout"
          : "other";
    await Investigations.updateOne(
      { orgId, _id: investigationId, state: { $in: ["queued", "running"] } },
      { $set: { state: "failed", finishedAt: new Date(), failure } },
    );
    await broadcast(orgId, "incidents");
  }
  if (kind === "index") {
    const { documentId, version } = scope
      .extend({
        documentId: id,
        version: z.number().int().positive(),
      })
      .parse(data);
    await Documents.updateOne(
      { orgId, _id: documentId, version, state: "pending" },
      { $set: { state: "failed" } },
    );
    await broadcast(orgId, "knowledge");
  }
  if (kind === "remediate" || kind === "verify-remediation")
    await failRemediation(orgId, scope.extend({ remediationId: id }).parse(data).remediationId);
  if (kind === "report") {
    const incidentId = scope.extend({ incidentId: id }).parse(data).incidentId;
    await Incidents.updateOne(
      { orgId, _id: incidentId, reportState: "pending" },
      { $set: { reportState: "failed" } },
    );
    await broadcast(orgId, "incidents");
  }
}
worker.on("failed", recordFailure);
aiWorker.on("failed", recordFailure);
await Promise.all([worker.waitUntilReady(), aiWorker.waitUntilReady()]);
const scheduleTick = () =>
  queue.upsertJobScheduler("heartbeat-and-demo", { every: 30000 }, { name: "tick", data: {} });
await scheduleTick();

let cursor = "";
let reconciliation: Promise<void> | undefined;
async function reconcile() {
  const orgs = await Orgs.find({
    _id: { $gt: cursor },
    ...(env.PUBLIC_DEMO_ONLY === "true"
      ? { demo: true, publicDemoExpiresAt: { $gt: new Date() } }
      : {}),
  })
    .sort({ _id: 1 })
    .limit(24)
    .select("_id")
    .lean();
  cursor = orgs.length === 24 ? orgs.at(-1)!._id : "";
  for (const org of orgs) await reconcileDurableJobs(org._id);
  if (!(await queue.getJobScheduler("heartbeat-and-demo"))) await scheduleTick();
}
function startReconciliation() {
  if (reconciliation) return;
  reconciliation = reconcile()
    .catch(() => logger.warn("Durable job reconciliation deferred"))
    .finally(() => {
      reconciliation = undefined;
    });
}
const reconcileTimer = durableJobsEnabled ? setInterval(startReconciliation, 5000) : undefined;
if (durableJobsEnabled) startReconciliation();
const health = createServer((request, response) => {
  if (request.url !== "/ready" && request.url !== "/health") {
    response.writeHead(404).end();
    return;
  }
  void redisPing().then(
    () =>
      response
        .writeHead(
          mongoose.connection.readyState === 1 && worker.isRunning() && aiWorker.isRunning()
            ? 200
            : 503,
        )
        .end(),
    () => response.writeHead(503).end(),
  );
});
health.listen(env.WORKER_PORT, env.HOST, () =>
  logger.info({ port: env.WORKER_PORT }, "SentraOps worker ready"),
);
let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  const limit = setTimeout(() => process.exit(1), 45000);
  limit.unref();
  clearInterval(reconcileTimer);
  health.close();
  await Promise.all([worker.close(), aiWorker.close(), reconciliation]);
  connection.disconnect();
  await closeRuntime();
  await disconnectDb();
  clearTimeout(limit);
}
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
