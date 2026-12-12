import { durableJobsEnabled, durableReceipt, enqueueWork } from "./durable-jobs.js";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { env } from "../../../packages/config/env.js";
import {
  demoScenarioInput,
  type DemoAvailability,
  type DemoRunStatus,
  type DemoScenarioReceipt,
  type Scenario,
} from "../../../packages/shared/contracts.js";
import {
  defaultTargets,
  demoPlaybooks,
  makeSamples,
  sampleServices,
} from "../../../demo/sample-application/scenarios.js";
import { Apps, Deployments, Documents, Objectives, Orgs, Services, Users, Versions } from "./db.js";
import { requireRole, signedIn, startSession } from "./auth.js";
import { createOrg } from "./organizations.js";
import { enqueueTelemetry } from "./telemetry.js";
import { simulatedObjective } from "./reliability.js";
import { audit, enforceQuota, findOr404, HttpError, parse, queue } from "./runtime.js";

const ensureEnabled = () => {
  if (env.DEMO_ENABLED !== "true") throw new HttpError(404, "Demo Lab is disabled.");
};
const publicDemoLifetimeMs = 60 * 60 * 1000;
export const demoPublic = Router();
demoPublic.get("/availability", (_req, res) => {
  res.json({
    enabled: env.DEMO_ENABLED === "true",
    dedicated: env.PUBLIC_DEMO_ONLY === "true",
  } satisfies DemoAvailability);
});
demoPublic.post("/session", rateLimit({ windowMs: 3600000, limit: 18 }), async (_req, res) => {
  ensureEnabled();
  if (env.PUBLIC_DEMO_ONLY === "true") {
    await enforceQuota("public-demo", "global", 60, 3600);
    const backlog = await queue.getJobCounts("waiting", "prioritized", "delayed");
    if (backlog.waiting + backlog.prioritized + backlog.delayed >= 500)
      throw new HttpError(503, "The demo is busy. Try again shortly.");
  }
  const publicDemoExpiresAt =
    env.PUBLIC_DEMO_ONLY === "true" ? new Date(Date.now() + publicDemoLifetimeMs) : undefined;
  const user = await Users.create({
    name: "Demo Operator",
    email: randomUUID() + "@demo.sentraops.invalid",
    passwordHash: "disabled",
    publicDemoExpiresAt,
  });
  const org = await createOrg(user._id, "Northstar Commerce", true, publicDemoExpiresAt);
  await initializeDemo(org._id);
  await startSession(res.status(201), user, undefined, publicDemoExpiresAt);
});
demoPublic.post("/workspace", signedIn, async (req, res) => {
  ensureEnabled();
  const ownerId = req.identity.userId;
  const existing = await Orgs.findOne({ ownerId, demo: true }).lean();
  if (existing) return res.json({ _id: existing._id });
  const org = await createOrg(ownerId, "Northstar Commerce", true);
  await initializeDemo(org._id);
  return res.status(201).json(org);
});
export const demoRouter = Router();
demoRouter.post("/demo/scenario", requireRole("engineer"), async (req, res) => {
  ensureEnabled();
  if (!req.tenant.demo)
    throw new HttpError(403, "Demo Lab requires an isolated simulated workspace.");
  const { orgId } = req.tenant;
  await enforceQuota("demo-scenario", orgId, 12);
  const input = parse(demoScenarioInput, req.body);
  const app = await findOr404(
    Apps.findOne({ orgId, demo: true }).lean(),
    "Demo application is unavailable.",
  );
  const service = await findOr404(
    Services.findOne({
      orgId,
      appId: app._id,
      ...(input.serviceId ? { _id: input.serviceId } : { name: defaultTargets[input.scenario] }),
    }).lean(),
  );
  const jobId = await applyScenario(orgId, app._id, service._id, service.name, input.scenario);
  await audit(
    orgId,
    "Demo scenario generated",
    input.scenario + " · " + service.name,
    req.identity.userId,
    service._id,
  );
  const receipt: DemoScenarioReceipt = { jobId, serviceId: service._id, scenario: input.scenario };
  res.status(202).json(receipt);
});
demoRouter.get("/demo/runs/:jobId", async (req, res) => {
  ensureEnabled();
  if (!req.tenant.demo) throw new HttpError(404, "Demo run unavailable.");
  const jobId = parse(z.string().regex(/^[a-f\d]{64}$/), req.params.jobId);
  if (durableJobsEnabled) {
    const receipt = await durableReceipt(req.tenant.orgId, jobId);
    if (receipt) {
      const status: DemoRunStatus = {
        state: receipt.state === "running" ? "processing" : receipt.state,
        queuedAt: receipt.createdAt.toISOString(),
        observedAt: receipt.observedAt,
      };
      res.json(status);
      return;
    }
  }
  const job = await queue.getJob(jobId);
  if (!job || job.name !== "telemetry" || job.data.orgId !== req.tenant.orgId)
    throw new HttpError(404, "Demo run unavailable.");
  const state = await job.getState();
  if (state === "unknown") throw new HttpError(404, "Demo run unavailable.");
  const status: DemoRunStatus = {
    state:
      state === "completed"
        ? "stored"
        : state === "active"
          ? "processing"
          : state === "failed"
            ? "failed"
            : "queued",
    queuedAt: new Date(job.timestamp).toISOString(),
    observedAt: job.data.events?.[0]?.timestamp,
  };
  res.json(status);
});

async function applyScenario(
  orgId: string,
  appId: string,
  serviceId: string,
  serviceName: string,
  selected: Scenario,
) {
  const size = selected === "traffic_spike" ? 165 : selected === "recovery" ? 32 : 36;
  const at = Date.now();
  return enqueueTelemetry(orgId, appId, makeSamples(serviceId, serviceName, at, size, selected));
}
async function initializeDemo(orgId: string) {
  const app = await Apps.create({
    orgId,
    name: "Commerce Platform",
    description: "Synthetic checkout and commerce telemetry generated inside this workspace.",
    demo: true,
  });
  const serviceIds = new Map(sampleServices.map((service) => [service.name, randomUUID()]));
  const dependencies: Record<string, string[]> = {
    "api-gateway": ["auth-service", "checkout-api", "product-catalog"],
    "checkout-api": ["inventory-db", "payments-service"],
    "product-catalog": ["inventory-db"],
    "orders-worker": ["inventory-db"],
  };
  const services = await Services.insertMany(
    sampleServices.map((service) => ({
      ...service,
      _id: serviceIds.get(service.name),
      dependencyIds: dependencies[service.name]?.map((name) => serviceIds.get(name)),
      orgId,
      appId: app._id,
      environment: "production",
    })),
  );
  const now = Date.now();
  const inventory = services.find((service) => service.name === "inventory-db");
  if (inventory)
    await Objectives.create({
      ...simulatedObjective,
      orgId,
      appId: app._id,
      serviceId: inventory._id,
      serviceName: inventory.name,
      environment: inventory.environment,
      revision: 1,
      effectiveAt: new Date(now - 86400000),
    });
  const transactions = services.flatMap((service, serviceIndex) => {
    const events = [];
    for (let bucket = 0; bucket < 48; bucket++) {
      const isPeak = Math.sin(bucket * 0.42) * 5 + Math.cos(bucket * 0.17 + 2) * 4;
      const count = Math.max(3, Math.round(13 + isPeak + Math.random() * 6 + (serviceIndex % 3)));
      events.push(
        ...makeSamples(
          service._id,
          service.name,
          now - (48 - bucket) * 1800000 + 1_100_000 + serviceIndex * 317,
          count,
          "recovery",
          false,
        ),
      );
    }
    return events;
  });
  for (let offset = 0; offset < transactions.length; offset += 300)
    await enqueueTelemetry(orgId, app._id, transactions.slice(offset, offset + 300));
  await enqueueTelemetry(
    orgId,
    app._id,
    services.flatMap((service) =>
      makeSamples(
        service._id,
        service.name,
        now - 1500,
        service.name === "payments-service" ? 18 : 12,
        service.name === "payments-service"
          ? "payment_failure"
          : service.name === "checkout-api"
            ? "latency"
            : "recovery",
      ),
    ),
  );
  await Deployments.insertMany(
    [
      {
        name: "payments-service",
        version: "4.12.0",
        commit: "983b2ce",
        time: 49,
        message: "Update authorization client connection settings",
        files: ["src/auth-client.ts", "package.json"],
      },
      {
        name: "checkout-api",
        version: "3.4.2",
        commit: "27e0fa4",
        time: 139,
        message: "Release checkout shipping estimates",
        files: ["src/checkout.ts", "src/shipping.ts"],
      },
      {
        name: "api-gateway",
        version: "2.8.1",
        commit: "b524a79",
        time: 265,
        message: "Improve gateway health probes",
        files: ["src/health.ts"],
      },
    ].map((entry) => ({
      orgId,
      appId: app._id,
      environment: "production",
      serviceId: services.find((service) => service.name === entry.name)?._id,
      version: entry.version,
      commit: entry.commit,
      at: new Date(now - entry.time * 60000),
      source: "demo",
      message: entry.message,
      files: entry.files,
    })),
  );
  for (const playbook of demoPlaybooks) {
    const document = await Documents.create({
      orgId,
      kind: "markdown",
      ...playbook,
      version: 1,
      state: "pending",
    });
    await Versions.create({ orgId, documentId: document._id, ...playbook, version: 1 });
    await enqueueWork(
      "index",
      { orgId, documentId: document._id, version: 1 },
      { jobId: "index-" + document._id + "-1" },
    );
  }
}
export async function tickDemo() {
  if (env.DEMO_ENABLED !== "true") return;
  const active = await Orgs.find({
    demo: true,
    ...(env.PUBLIC_DEMO_ONLY === "true"
      ? { publicDemoExpiresAt: { $gt: new Date() } }
      : { createdAt: { $gt: new Date(Date.now() - publicDemoLifetimeMs) } }),
  })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();
  for (const org of active) {
    const app = await Apps.findOne({ orgId: org._id, demo: true }).lean();
    if (!app) continue;
    const services = await Services.find({ orgId: org._id, appId: app._id }).limit(20).lean();
    const at = Date.now() - 1000;
    const events = services.flatMap((service) => makeSamples(service._id, service.name, at, 3));
    if (events.length) await enqueueTelemetry(org._id, app._id, events, false);
  }
}
