import { enqueueWork } from "./durable-jobs.js";
import { Router } from "express";
import { env } from "../../../packages/config/env.js";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import {
  environment,
  id,
  levels,
  name,
  serviceInput,
  telemetryBatch,
  workspaceSearchQuery,
  type DashboardData,
  type TelemetryEvent,
  type WorkspaceSearchResult,
  type WorkspaceSignal,
} from "../../../packages/shared/contracts.js";
import {
  Apps,
  Deployments,
  Documents,
  Incidents,
  Investigations,
  Keys,
  Orgs,
  Services,
  Telemetry,
  type Observation,
} from "./db.js";
import {
  audit,
  broadcast,
  enforceQuota,
  esc,
  findOr404,
  hash,
  HttpError,
  parse,
  queue,
  redactText,
  secret,
} from "./runtime.js";
import { requireRole } from "./auth.js";

const description = z.string().trim().max(600).default("");
export const catalog = Router();
catalog.get("/search", async (req, res) => {
  const { q } = parse(workspaceSearchQuery, req.query);
  const { orgId } = req.tenant;
  const match = new RegExp(esc(q), "i");
  const [apps, services, incidents, runbooks] = await Promise.all([
    Apps.find({ orgId, name: match })
      .select("name")
      .sort({ name: 1 })
      .limit(5)
      .maxTimeMS(1500)
      .lean(),
    Services.find({ orgId, name: match })
      .select("name environment")
      .sort({ name: 1 })
      .limit(5)
      .maxTimeMS(1500)
      .lean(),
    Incidents.find({ orgId, $or: [{ title: match }, { serviceName: match }] })
      .select("title serviceName")
      .sort({ detectedAt: -1 })
      .limit(5)
      .maxTimeMS(1500)
      .lean(),
    Documents.find({ orgId, title: match })
      .select("title kind")
      .sort({ updatedAt: -1 })
      .limit(5)
      .maxTimeMS(1500)
      .lean(),
  ]);
  const results: WorkspaceSearchResult[] = [
    ...apps.map(({ _id, name }): WorkspaceSearchResult => ({
      id: _id,
      label: name,
      kind: "application",
    })),
    ...services.map(({ _id, name, environment }): WorkspaceSearchResult => ({
      id: _id,
      label: name,
      kind: "service",
      detail: environment,
    })),
    ...incidents.map(({ _id, title, serviceName }): WorkspaceSearchResult => ({
      id: _id,
      label: title,
      kind: "incident",
      detail: serviceName,
    })),
    ...runbooks.map(({ _id, title, kind }): WorkspaceSearchResult => ({
      id: _id,
      label: title,
      kind: "runbook",
      detail: kind,
    })),
  ];
  res.json(results);
});
catalog.get("/applications", async (req, res) => {
  res.json(await Apps.find({ orgId: req.tenant.orgId }).sort({ name: 1 }).limit(200).lean());
});
catalog.post("/applications", requireRole("engineer"), async (req, res) => {
  const data = parse(z.object({ name, description }).strict(), req.body);
  const orgId = req.tenant.orgId;
  if ((await Apps.countDocuments({ orgId })) >= 200)
    throw new HttpError(409, "Application limit reached.");
  const app = await Apps.create({ ...data, orgId });
  await audit(orgId, "Application registered", app.name, req.identity.userId, app._id);
  const key = await createKey(orgId, app._id, "Default");
  res.status(201).json({ application: app, key });
});
catalog.patch("/applications/:appId", requireRole("engineer"), async (req, res) => {
  const appId = parse(id, req.params.appId);
  const { orgId } = req.tenant;
  const input = parse(
    z.object({ name: name.optional(), description: description.optional() }).strict(),
    req.body,
  );
  const app = await findOr404(
    Apps.findOneAndUpdate({ _id: appId, orgId }, { $set: input }, { new: true }).lean(),
  );
  await audit(orgId, "Application updated", app.name, req.identity.userId, appId);
  res.json(app);
});
catalog.get("/services", async (req, res) => {
  const filter = parse(
    z.object({ appId: id.optional(), environment: environment.optional() }).strict(),
    req.query,
  );
  res.json(
    await Services.find({ orgId: req.tenant.orgId, ...filter })
      .sort({ name: 1 })
      .limit(500)
      .lean(),
  );
});
catalog.post("/services", requireRole("engineer"), async (req, res) => {
  const data = parse(serviceInput, req.body);
  const { orgId } = req.tenant;
  await findOr404(Apps.findOne({ _id: data.appId, orgId }).lean());
  if ((await Services.countDocuments({ orgId })) >= 500)
    throw new HttpError(409, "Service limit reached.");
  await validateDependencies(orgId, data.dependencyIds);
  const entry = await Services.create({ ...data, orgId });
  await audit(orgId, "Service registered", data.name, req.identity.userId, entry._id);
  res.status(201).json(entry);
});
catalog.patch("/services/:serviceId", requireRole("engineer"), async (req, res) => {
  const serviceId = parse(id, req.params.serviceId);
  const data = parse(serviceInput.omit({ appId: true }).partial(), req.body);
  const { orgId } = req.tenant;
  await validateDependencies(orgId, data.dependencyIds, serviceId);
  const entry = await findOr404(
    Services.findOneAndUpdate({ _id: serviceId, orgId }, { $set: data }, { new: true }).lean(),
  );
  await audit(orgId, "Service updated", entry.name, req.identity.userId, serviceId);
  res.json(entry);
});
async function validateDependencies(orgId: string, ids?: string[], serviceId?: string) {
  if (!ids?.length) return;
  if (new Set(ids).size !== ids.length || (serviceId && ids.includes(serviceId)))
    throw new HttpError(400, "Choose distinct dependencies other than the service itself.");
  if ((await Services.countDocuments({ orgId, _id: { $in: ids } })) !== ids.length)
    throw new HttpError(400, "Choose dependencies registered in this workspace.");
}
export async function createKey(orgId: string, appId: string, keyName: string) {
  const value = "so_" + secret();
  const key = await Keys.create({
    orgId,
    appId,
    name: keyName,
    prefix: value.slice(0, 11),
    hash: hash(value),
  });
  return { _id: key._id, value, prefix: key.prefix, name: key.name };
}
catalog.get("/applications/:appId/keys", requireRole("engineer"), async (req, res) => {
  const appId = parse(id, req.params.appId);
  await findOr404(Apps.findOne({ _id: appId, orgId: req.tenant.orgId }).lean());
  res.json(
    await Keys.find({ orgId: req.tenant.orgId, appId })
      .select("name prefix revokedAt createdAt")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
  );
});
catalog.post("/applications/:appId/keys", requireRole("engineer"), async (req, res) => {
  const appId = parse(id, req.params.appId);
  const data = parse(z.object({ name }).strict(), req.body);
  const { orgId } = req.tenant;
  await findOr404(Apps.findOne({ _id: appId, orgId }).lean());
  if ((await Keys.countDocuments({ orgId, appId, revokedAt: { $exists: false } })) >= 20)
    throw new HttpError(409, "Active key limit reached.");
  const key = await createKey(orgId, appId, data.name);
  await audit(orgId, "Ingestion key created", key.prefix, req.identity.userId, appId);
  res.status(201).json(key);
});
catalog.delete("/applications/:appId/keys/:keyId", requireRole("engineer"), async (req, res) => {
  const appId = parse(id, req.params.appId);
  const keyId = parse(id, req.params.keyId);
  const { orgId } = req.tenant;
  const key = await findOr404(
    Keys.findOneAndUpdate(
      { _id: keyId, orgId, appId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } },
    ).lean(),
  );
  await audit(orgId, "Ingestion key revoked", key.prefix, req.identity.userId, appId);
  res.sendStatus(204);
});

const cleanAttributes = (attributes?: TelemetryEvent["attributes"]) =>
  Object.fromEntries(
    Object.entries(attributes ?? {})
      .filter(
        ([key]) =>
          /^[a-zA-Z0-9_.-]+$/.test(key) &&
          !/^(?:__proto__|constructor|prototype)$|authorization|password|secret|token|cookie|api[_-]?key|email/i.test(
            key,
          ),
      )
      .map(([key, value]) => [key, typeof value === "string" ? redactText(value) : value]),
  );
export async function enqueueTelemetry(
  orgId: string,
  appId: string,
  events: TelemetryEvent[],
  durable = true,
) {
  const serviceIds = [...new Set(events.map((entry) => entry.serviceId))];
  if (
    (await Services.countDocuments({ orgId, appId, _id: { $in: serviceIds } })) !==
    serviceIds.length
  )
    throw new HttpError(404, "One or more services do not belong to this application.");
  const now = Date.now();
  if (
    events.some((entry) => {
      const at = Date.parse(entry.timestamp);
      return at < now - 7 * 86400000 || at > now + 300000;
    })
  )
    throw new HttpError(
      422,
      "Event timestamps must be within the last seven days and at most five minutes ahead.",
    );
  const unique = new Map<string, TelemetryEvent>();
  for (const event of events) if (!unique.has(event.eventId)) unique.set(event.eventId, event);
  const cleaned = [...unique.values()].map((event) => ({
    ...event,
    message: event.message ? redactText(event.message) : undefined,
    attributes: cleanAttributes(event.attributes),
    ...(event.span ? { span: { ...event.span, name: redactText(event.span.name) } } : {}),
  }));
  const jobId = hash(orgId + appId + [...unique.keys()].sort().join(""));
  if (durable)
    await enqueueWork(
      "telemetry",
      { orgId, appId, events: cleaned },
      { jobId, observedAt: cleaned[0]?.timestamp },
    );
  else await queue.add("telemetry", { orgId, appId, events: cleaned }, { jobId });
  return jobId;
}
export const ingestion = Router();
export async function scopedIngestionKey(authorization: string | undefined) {
  if (env.PUBLIC_DEMO_ONLY === "true")
    throw new HttpError(403, "The public demo accepts only built-in simulations.");
  const rawKey = authorization?.match(/^Bearer (so_[A-Za-z0-9_-]{43})$/)?.[1];
  if (!rawKey) throw new HttpError(401, "A scoped ingestion key is required.");
  const key = await Keys.findOne({ hash: hash(rawKey), revokedAt: { $exists: false } }).lean();
  if (!key) throw new HttpError(401, "Ingestion key is invalid or revoked.");
  await enforceQuota("ingest", key._id, 180);
  return key;
}
ingestion.post(
  "/telemetry",
  rateLimit({ windowMs: 60000, limit: 240, standardHeaders: "draft-8", legacyHeaders: false }),
  async (req, res) => {
    const key = await scopedIngestionKey(req.get("authorization"));
    const { events } = parse(telemetryBatch, req.body);
    res.status(202).json({
      accepted: events.length,
      jobId: await enqueueTelemetry(key.orgId, key.appId, events),
    });
  },
);
export async function storeTelemetry(
  orgId: string,
  appId: string,
  events: TelemetryEvent[],
  scheduleDetection = true,
) {
  const [org, services] = await Promise.all([
    Orgs.findById(orgId).lean(),
    Services.find({
      orgId,
      appId,
      _id: { $in: [...new Set(events.map((event) => event.serviceId))] },
    }).lean(),
  ]);
  if (!org || !services.length) return;
  const lookup = new Map(services.map((entry) => [entry._id, entry]));
  const valid = events.filter((event) => lookup.has(event.serviceId));
  if (!valid.length) return;
  await Telemetry.bulkWrite(
    valid.map(({ timestamp, ...event }) => ({
      updateOne: {
        filter: { orgId, appId, eventId: event.eventId },
        update: {
          $setOnInsert: {
            ...event,
            orgId,
            appId,
            environment: lookup.get(event.serviceId)?.environment,
            at: new Date(timestamp),
            expiresAt: new Date(Date.parse(timestamp) + org.retentionDays * 86400000),
          },
        },
        upsert: true,
      },
    })),
  );
  for (const service of services) {
    const beatIds = valid
      .filter((event) => event.serviceId === service._id && event.kind === "heartbeat")
      .map((event) => event.eventId);
    if (!beatIds.length) continue;
    const newest = await Telemetry.findOne({
      orgId,
      appId,
      serviceId: service._id,
      kind: "heartbeat",
      eventId: { $in: beatIds },
    })
      .sort({ at: -1 })
      .select("at")
      .lean();
    if (newest)
      await Services.updateOne(
        { _id: service._id, orgId, appId },
        { $max: { lastHeartbeat: newest.at } },
      );
  }
  if (scheduleDetection)
    await queue.add("detect", { orgId, serviceIds: services.map((service) => service._id) });
  await broadcast(orgId, "telemetry");
}

const baseQuery = z.object({
  appId: id.optional(),
  serviceId: id.optional(),
  environment: environment.optional(),
  hours: z.coerce.number().int().min(1).max(168).default(24),
});
export const logsQuery = baseQuery
  .extend({
    q: z.string().trim().max(100).optional(),
    level: z.enum(levels).optional(),
    traceId: z
      .string()
      .regex(/^[a-f0-9]{32}$/i)
      .optional(),
    record: id.optional(),
    page: z.coerce.number().int().min(1).max(500).default(1),
  })
  .strict();
export const scopeQuery = baseQuery.strict();
export function withinHours(hours: number) {
  return { $gte: new Date(Date.now() - hours * 3600000), $lte: new Date() };
}
export function sourceQuery(orgId: string, query: z.infer<typeof logsQuery>) {
  const { q, level, traceId, record, hours, page: _page, ...scope } = query;
  void _page;
  return {
    orgId,
    ...scope,
    ...(traceId || record ? {} : { kind: "log", at: withinHours(hours) }),
    ...(traceId ? { traceId } : {}),
    ...(record ? { _id: record } : {}),
    ...(level ? { level } : {}),
    ...(q ? { message: { $regex: esc(q), $options: "i" } } : {}),
  };
}
export const observations = Router();
observations.get("/logs", async (req, res) => {
  const data = parse(logsQuery, req.query);
  const filter = sourceQuery(req.tenant.orgId, data);
  const [items, count] = await Promise.all([
    Telemetry.find(filter)
      .sort({ at: -1, _id: -1 })
      .skip((data.page - 1) * 35)
      .limit(35)
      .maxTimeMS(4000)
      .lean(),
    Telemetry.countDocuments(filter).maxTimeMS(4000),
  ]);
  const services = await Services.find({
    orgId: req.tenant.orgId,
    _id: { $in: [...new Set(items.map((entry) => entry.serviceId))] },
  })
    .select("name")
    .lean();
  const names = new Map(services.map((entry) => [entry._id, entry.name]));
  res.json({
    items: items.map((entry) => ({ ...entry, serviceName: names.get(entry.serviceId) })),
    count,
    page: data.page,
  });
});
const csvCell = (value: unknown) => {
  let text = String(value ?? "");
  if (/^[\s]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
};
export function csv(rows: unknown[][]) {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
observations.get("/logs/export", requireRole("engineer"), async (req, res) => {
  const data = parse(logsQuery, req.query);
  const events = await Telemetry.find(sourceQuery(req.tenant.orgId, data))
    .sort({ at: -1 })
    .limit(5000)
    .maxTimeMS(4000)
    .lean();
  await audit(
    req.tenant.orgId,
    "Logs exported",
    String(events.length) + " records",
    req.identity.userId,
  );
  res
    .attachment("sentraops-logs.csv")
    .type("text/csv")
    .send(
      csv([
        ["Timestamp", "Kind", "Level", "Message", "Service ID", "Trace ID"],
        ...events.map((entry) => [
          entry.at.toISOString(),
          entry.kind,
          entry.level,
          entry.message,
          entry.serviceId,
          entry.traceId,
        ]),
      ]),
    );
});
export const percentile = (sorted: number[], p: number) =>
  sorted.length ? sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] : null;
export const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
export const isError = (event: { statusCode?: number }) => (event.statusCode ?? 0) >= 500;
export function summarize(
  events: Pick<Observation, "kind" | "durationMs" | "statusCode" | "cpu" | "memoryMb">[],
) {
  const totals = metricAccumulator();
  const durations: number[] = [];
  for (const event of events) {
    collectMetric(totals, event);
    if (event.kind === "request" && event.durationMs !== undefined)
      durations.push(event.durationMs);
  }
  durations.sort((a, b) => a - b);
  return {
    ...metricValues(totals),
    p95: percentile(durations, 0.95),
    p99: percentile(durations, 0.99),
  };
}
type MetricAccumulator = ReturnType<typeof metricAccumulator>;
function metricAccumulator() {
  return {
    requests: 0,
    errors: 0,
    cpu: 0,
    cpuCount: 0,
    memory: 0,
    memoryCount: 0,
    latency: 0,
    latencyCount: 0,
  };
}
function collectMetric(
  target: MetricAccumulator,
  event: Pick<Observation, "kind" | "durationMs" | "statusCode" | "cpu" | "memoryMb">,
) {
  if (event.kind === "request") {
    target.requests++;
    if (isError(event)) target.errors++;
    if (event.durationMs !== undefined) {
      target.latency += event.durationMs;
      target.latencyCount++;
    }
  }
  if (event.cpu !== undefined) {
    target.cpu += event.cpu;
    target.cpuCount++;
  }
  if (event.memoryMb !== undefined) {
    target.memory += event.memoryMb;
    target.memoryCount++;
  }
}
function metricValues(value: MetricAccumulator) {
  const errorRate = value.requests ? (100 * value.errors) / value.requests : null;
  return {
    requests: value.requests,
    errorRate,
    avgLatency: value.latencyCount ? value.latency / value.latencyCount : null,
    availability: errorRate === null ? null : 100 - errorRate,
    cpu: value.cpuCount ? value.cpu / value.cpuCount : null,
    memoryMb: value.memoryCount ? value.memory / value.memoryCount : null,
  };
}
async function healthCounts(filter: Record<string, unknown>) {
  const counts = await Services.aggregate<{ _id: string; count: number }>([
    { $match: filter },
    { $group: { _id: "$health", count: { $sum: 1 } } },
  ]).option({ maxTimeMS: 4000 });
  const health: Record<string, number> = { healthy: 0, degraded: 0, down: 0, unknown: 0 };
  for (const { _id, count } of counts) {
    const key = Object.hasOwn(health, _id) ? _id : "unknown";
    health[key] += count;
  }
  return health;
}
observations.get("/signal", async (req, res) => {
  const scope = parse(z.object({ environment: environment.optional() }).strict(), req.query);
  const filter = { orgId: req.tenant.orgId, ...scope };
  const [health, active, critical, latest] = await Promise.all([
    healthCounts(filter),
    Incidents.countDocuments({ ...filter, active: true }).maxTimeMS(2000),
    Incidents.countDocuments({ ...filter, active: true, severity: "critical" }).maxTimeMS(2000),
    Telemetry.findOne({
      ...filter,
      kind: { $in: ["request", "log", "heartbeat", "resource", "trace"] },
    })
      .sort({ at: -1 })
      .select("at -_id")
      .maxTimeMS(2000)
      .lean(),
  ]);
  const signal: WorkspaceSignal = {
    health,
    active,
    critical,
    lastObservedAt: latest?.at.toISOString() ?? null,
    checkedAt: new Date().toISOString(),
  };
  res.json(signal);
});
export async function dashboard(
  orgId: string,
  query: z.infer<typeof scopeQuery>,
): Promise<DashboardData> {
  const { hours, serviceId, ...scope } = query;
  const serviceFilter = { orgId, ...scope, ...(serviceId ? { _id: serviceId } : {}) };
  const shared = { orgId, ...scope, ...(serviceId ? { serviceId } : {}) };
  const activeFilter = { ...shared, active: true };
  const at = withinHours(hours);
  const sampleLimit = 30000;
  const selectedService = serviceId ? await Services.findOne(serviceFilter).lean() : null;
  const [
    events,
    services,
    incidents,
    deployments,
    severityCounts,
    investigations,
    health,
    applications,
  ] = await Promise.all([
    Telemetry.find({ ...shared, at, kind: { $in: ["request", "resource"] } })
      .sort({ at: -1 })
      .limit(sampleLimit + 1)
      .maxTimeMS(7000)
      .select("kind at durationMs statusCode cpu memoryMb -_id")
      .lean(),
    serviceId
      ? Promise.resolve(selectedService ? [selectedService] : [])
      : Services.find(serviceFilter).sort({ name: 1 }).limit(500).lean(),
    Incidents.find({ ...shared, $or: [{ active: true }, { detectedAt: at }] })
      .sort({ active: -1, detectedAt: -1 })
      .limit(8)
      .lean(),
    serviceId && !selectedService
      ? Promise.resolve([])
      : Deployments.find({
          orgId,
          ...scope,
          ...(selectedService
            ? {
                appId: selectedService.appId,
                environment: selectedService.environment,
                $or: [{ serviceId }, { serviceId: { $exists: false } }],
              }
            : {}),
          at,
        })
          .sort({ at: -1 })
          .limit(6)
          .lean(),
    Incidents.aggregate<{ _id: keyof DashboardData["incidentSeverity"]; count: number }>([
      { $match: activeFilter },
      { $group: { _id: "$severity", count: { $sum: 1 } } },
    ]).option({ maxTimeMS: 4000 }),
    Investigations.aggregate<DashboardData["investigations"][number]>([
      { $match: { orgId, createdAt: at } },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $lookup: {
          from: Incidents.collection.name,
          localField: "incidentId",
          foreignField: "_id",
          pipeline: [{ $match: shared }, { $project: { title: 1, serviceName: 1 } }],
          as: "incident",
        },
      },
      { $unwind: "$incident" },
      { $limit: 4 },
      {
        $project: {
          state: 1,
          mode: 1,
          createdAt: 1,
          title: "$incident.title",
          serviceName: "$incident.serviceName",
        },
      },
    ]).option({ maxTimeMS: 4000 }),
    healthCounts(serviceFilter),
    scope.appId || scope.environment || serviceId
      ? Services.distinct("appId", serviceFilter).then((ids) => ids.length)
      : Apps.countDocuments({ orgId }),
  ]);
  const sampled = events.length > sampleLimit;
  if (sampled) events.pop();
  const step = Math.ceil((hours * 3600000) / 24);
  const start = at.$gte.getTime();
  const bins = Array.from({ length: 24 }, metricAccumulator);
  const totals = metricAccumulator();
  const durations: { index: number; duration: number }[] = [];
  for (const event of events) {
    const index = Math.min(23, Math.max(0, Math.floor((event.at.getTime() - start) / step)));
    collectMetric(bins[index], event);
    collectMetric(totals, event);
    if (event.kind === "request" && event.durationMs !== undefined)
      durations.push({ index, duration: event.durationMs });
  }
  durations.sort((a, b) => a.duration - b.duration);
  const binDurations = bins.map(() => [] as number[]);
  for (const { index, duration } of durations) binDurations[index].push(duration);
  const windowDurations = durations.map(({ duration }) => duration);
  const incidentSeverity = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const { _id, count } of severityCounts) incidentSeverity[_id] = count;
  const active = severityCounts.reduce((sum, entry) => sum + entry.count, 0);
  return JSON.parse(
    JSON.stringify({
      totals: {
        services: Object.values(health).reduce((sum, count) => sum + count, 0),
        applications,
        active,
        critical: incidentSeverity.critical,
        ...metricValues(totals),
        p95: percentile(windowDurations, 0.95),
        p99: percentile(windowDurations, 0.99),
      },
      points: bins.map((bin, index) => ({
        at: new Date(start + step * index),
        ...metricValues(bin),
        p95: percentile(binDurations[index], 0.95),
        p99: percentile(binDurations[index], 0.99),
      })),
      health,
      services,
      incidents,
      incidentSeverity,
      investigations,
      deployments,
      sampleSize: events.length,
      sampled,
    }),
  ) as DashboardData;
}
const dashboardReads = new Map<string, Promise<DashboardData>>();
observations.get("/dashboard", async (req, res) => {
  const { orgId } = req.tenant;
  const scope = parse(scopeQuery, req.query);
  const key = JSON.stringify([orgId, scope.hours, scope.appId, scope.environment, scope.serviceId]);
  const pending = dashboardReads.get(key);
  if (pending) return res.json(await pending);
  if (dashboardReads.size >= 64) return res.json(await dashboard(orgId, scope));

  // Share simultaneous reads of the same tenant and scope. Completed results are never retained.
  const result = dashboard(orgId, scope);
  dashboardReads.set(key, result);
  try {
    res.json(await result);
  } finally {
    dashboardReads.delete(key);
  }
});
