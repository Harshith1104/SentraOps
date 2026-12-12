import { enqueueWork } from "./durable-jobs.js";
import { Router } from "express";
import { z } from "zod";
import { env } from "../../../packages/config/env.js";
import {
  environment,
  evaluationBenchmarkSchema,
  id,
  investigationInput,
  ruleSchema,
  severity,
  status,
  transitions,
} from "../../../packages/shared/contracts.js";
import {
  Incidents,
  Investigations,
  Members,
  Reports,
  Rules,
  Timeline,
  type IncidentRecord,
} from "./db.js";
import {
  audit,
  aiQueue,
  broadcast,
  duplicate,
  enforceQuota,
  findOr404,
  HttpError,
  logger,
  parse,
  redactText,
} from "./runtime.js";
import { requireRole } from "./auth.js";
import { getRules } from "./detection.js";
import { csv, mean, withinHours, dashboard } from "./telemetry.js";
import { assembleReport, enqueueReport } from "./reports.js";
import benchmarkArtifact from "../../../docs/ai-benchmarks.json" with { type: "json" };

export const incidentRouter = Router();
const benchmarks = z.array(evaluationBenchmarkSchema).max(30).parse(benchmarkArtifact);
incidentRouter.get("/evaluation-benchmarks", (_req, res) => res.json(benchmarks));
incidentRouter.get("/investigation-evaluations", async (req, res) => {
  const results = await Investigations.aggregate([
    { $match: { orgId: req.tenant.orgId } },
    { $sort: { createdAt: -1 } },
    { $limit: 1000 },
    {
      $group: {
        _id: {
          configuration: { $ifNull: ["$configuration", "agentic"] },
          mode: { $ifNull: ["$mode", "unreported"] },
          model: { $ifNull: ["$model", null] },
        },
        total: { $sum: 1 },
        completed: { $sum: { $cond: [{ $eq: ["$state", "completed"] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $eq: ["$state", "failed"] }, 1, 0] } },
        abstained: {
          $sum: { $cond: [{ $eq: ["$report.status", "insufficient_evidence"] }, 1, 0] },
        },
        excerptChecked: {
          $sum: { $cond: [{ $eq: ["$verification.method", "exact-excerpt"] }, 1, 0] },
        },
        rejectedHypotheses: { $sum: "$verification.rejectedHypotheses" },
        averageMs: { $avg: "$elapsedMs" },
        averageQueueMs: {
          $avg: {
            $cond: [
              { $gte: ["$startedAt", "$createdAt"] },
              { $subtract: ["$startedAt", "$createdAt"] },
              null,
            ],
          },
        },
        inputTokens: { $sum: "$inputTokens" },
        outputTokens: { $sum: "$outputTokens" },
        inputUsage: { $sum: { $cond: [{ $isNumber: "$inputTokens" }, 1, 0] } },
        outputUsage: { $sum: { $cond: [{ $isNumber: "$outputTokens" }, 1, 0] } },
        runsWithAttempts: { $sum: { $cond: [{ $isNumber: "$attempts" }, 1, 0] } },
        retries: {
          $sum: { $cond: [{ $gt: ["$attempts", 1] }, { $subtract: ["$attempts", 1] }, 0] },
        },
        providerFailures: {
          $sum: {
            $cond: [
              { $in: ["$failure", ["provider_http", "configuration", "invalid_output"]] },
              1,
              0,
            ],
          },
        },
        providerTimeouts: { $sum: { $cond: [{ $eq: ["$failure", "provider_timeout"] }, 1, 0] } },
      },
    },
    {
      $project: {
        _id: 0,
        configuration: "$_id.configuration",
        mode: "$_id.mode",
        model: "$_id.model",
        total: 1,
        completed: 1,
        failed: 1,
        abstained: 1,
        excerptChecked: 1,
        rejectedHypotheses: 1,
        averageMs: 1,
        averageQueueMs: 1,
        inputTokens: { $cond: [{ $gt: ["$inputUsage", 0] }, "$inputTokens", null] },
        outputTokens: { $cond: [{ $gt: ["$outputUsage", 0] }, "$outputTokens", null] },
        retries: { $cond: [{ $gt: ["$runsWithAttempts", 0] }, "$retries", null] },
        providerFailures: 1,
        providerTimeouts: 1,
      },
    },
    { $sort: { configuration: 1, mode: 1, model: 1 } },
  ]).option({ maxTimeMS: 3000 });
  res.json(results);
});
const bodyText = z.string().trim().min(1).max(3000);
const incidentQuery = z
  .object({
    severity: severity.optional(),
    status: status.optional(),
    serviceId: id.optional(),
    appId: id.optional(),
    environment: environment.optional(),
    hours: z.coerce.number().int().min(1).max(2160).optional(),
    page: z.coerce.number().int().min(1).max(500).default(1),
  })
  .strict();
incidentRouter.get("/incidents", async (req, res) => {
  const { page, hours, ...filter } = parse(incidentQuery, req.query);
  const match = {
    orgId: req.tenant.orgId,
    ...filter,
    ...(hours ? { detectedAt: withinHours(hours) } : {}),
  };
  const [items, count] = await Promise.all([
    Incidents.find(match)
      .sort({ detectedAt: -1 })
      .skip((page - 1) * 35)
      .limit(35)
      .lean(),
    Incidents.countDocuments(match),
  ]);
  res.json({ items, count, page });
});
const readIncident = (orgId: string, incidentId: string) =>
  findOr404(Incidents.findOne({ orgId, _id: incidentId }).lean(), "Incident not found.");
incidentRouter.get("/incidents/:incidentId", async (req, res) => {
  const incidentId = parse(id, req.params.incidentId);
  const { orgId } = req.tenant;
  const incident = await readIncident(orgId, incidentId);
  const [timeline, investigations] = await Promise.all([
    Timeline.find({ orgId, incidentId }).sort({ createdAt: -1 }).limit(100).lean(),
    Investigations.find({ orgId, incidentId }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);
  res.json({ incident, timeline, investigations });
});
incidentRouter.patch("/incidents/:incidentId", requireRole("engineer"), async (req, res) => {
  const incidentId = parse(id, req.params.incidentId);
  const { orgId } = req.tenant;
  const input = parse(
    z
      .object({
        status: status.optional(),
        assigneeId: id.nullable().optional(),
        resolution: bodyText.optional(),
      })
      .strict()
      .refine((p) => Object.keys(p).length > 0),
    req.body,
  );
  const current = await readIncident(orgId, incidentId);
  if (
    input.status &&
    input.status !== current.status &&
    !transitions[current.status].includes(input.status)
  )
    throw new HttpError(409, "Incident status transition is not allowed.");
  if (input.status === "resolved" && !input.resolution && !current.resolution)
    throw new HttpError(400, "Resolution notes are required.");
  if (
    input.assigneeId &&
    !(await Members.exists({
      orgId,
      userId: input.assigneeId,
      role: { $in: ["owner", "admin", "engineer"] },
    }))
  )
    throw new HttpError(400, "Choose a workspace engineer.");
  const update: Partial<IncidentRecord> = {};
  const now = new Date();
  if (input.status && input.status !== current.status) {
    update.status = input.status;
    if (
      !current.acknowledgedAt &&
      ["acknowledged", "investigating", "mitigated"].includes(input.status)
    )
      update.acknowledgedAt = now;
    if (input.status === "resolved") {
      update.resolvedAt = now;
      update.active = false;
      update.reportState = "pending";
    }
  }
  if (input.resolution) update.resolution = redactText(input.resolution);
  if (input.assigneeId) update.assigneeId = input.assigneeId;
  const incident = await Incidents.findOneAndUpdate(
    { _id: incidentId, orgId, updatedAt: current.updatedAt },
    {
      $set: update,
      ...(input.assigneeId === null ? { $unset: { assigneeId: "" } } : {}),
    },
    { new: true },
  ).lean();
  if (!incident) throw new HttpError(409, "Incident changed. Reload and retry.");
  const action = update.status
    ? "Status changed"
    : input.assigneeId !== undefined
      ? "Assignment changed"
      : "Resolution updated";
  const detail = [
    update.status ? current.status + " → " + update.status : "",
    input.assigneeId ? "Assigned to " + input.assigneeId : "",
    input.assigneeId === null ? "Assignment cleared" : "",
    update.resolution ?? "",
  ]
    .filter(Boolean)
    .join(" · ");
  await Promise.all([
    Timeline.create({
      orgId,
      incidentId,
      action,
      detail,
      actorId: req.identity.userId,
      status: update.status,
      createdAt: now,
    }),
    audit(orgId, action, detail, req.identity.userId, incidentId),
  ]);
  if (input.assigneeId && current.assigneeId !== input.assigneeId)
    await enqueueWork("notify", {
      orgId,
      incidentId,
      title: "Assigned: " + incident.title,
      userId: input.assigneeId,
      dedupe: "assign-" + incidentId + "-" + now.getTime(),
    });
  if (update.reportState === "pending")
    await enqueueReport(orgId, incidentId).catch(() =>
      logger.warn({ incidentId }, "Resolution report will be recovered by the worker"),
    );
  await broadcast(orgId, "incidents");
  res.json(incident);
});
incidentRouter.post(
  "/incidents/:incidentId/comments",
  requireRole("engineer"),
  async (req, res) => {
    const { orgId } = req.tenant;
    const incidentId = parse(id, req.params.incidentId);
    const { text } = parse(z.object({ text: bodyText }).strict(), req.body);
    await readIncident(orgId, incidentId);
    const comment = await Timeline.create({
      orgId,
      incidentId,
      action: "Comment",
      actorId: req.identity.userId,
      detail: redactText(text),
    });
    await audit(
      orgId,
      "Incident comment added",
      "Comment added to the incident timeline",
      req.identity.userId,
      incidentId,
    );
    await broadcast(orgId, "incidents");
    res.status(201).json(comment);
  },
);
incidentRouter.get("/investigations", async (req, res) => {
  const { record } = parse(z.object({ record: id.optional() }).strict(), req.query);
  res.json(
    await Investigations.find({ orgId: req.tenant.orgId, ...(record ? { _id: record } : {}) })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean(),
  );
});
incidentRouter.post(
  "/incidents/:incidentId/investigations",
  requireRole("engineer"),
  async (req, res) => {
    const incidentId = parse(id, req.params.incidentId);
    const { orgId } = req.tenant;
    const { configuration } = parse(investigationInput, req.body);
    await readIncident(orgId, incidentId);
    await enforceQuota("investigation", orgId + ":" + req.identity.userId, 8);
    if (env.PUBLIC_DEMO_ONLY === "true") {
      await enforceQuota("public-demo-investigation", orgId, 12, 3600);
      const backlog = await aiQueue.getJobCounts("waiting", "delayed");
      if (backlog.waiting + backlog.delayed >= 50)
        throw new HttpError(503, "The investigation queue is busy. Try again shortly.");
    }
    let record;
    try {
      record = await Investigations.create({
        orgId,
        incidentId,
        requestedBy: req.identity.userId,
        state: "queued",
        configuration,
      });
    } catch (error) {
      if (duplicate(error)) throw new HttpError(409, "An investigation is already running.");
      throw error;
    }
    try {
      await enqueueWork(
        "investigate",
        { orgId, investigationId: record._id },
        { jobId: "investigation-" + record._id, lane: "ai", attempts: 2 },
      );
    } catch (error) {
      await Investigations.updateOne(
        { orgId, _id: record._id, state: "queued" },
        { $set: { state: "failed", finishedAt: new Date() } },
      );
      throw error;
    }
    await audit(orgId, "Investigation requested", incidentId, req.identity.userId, record._id);
    await broadcast(orgId, "incidents");
    res.status(202).json(record);
  },
);
incidentRouter.patch(
  "/investigations/:investigationId",
  requireRole("engineer"),
  async (req, res) => {
    const _id = parse(id, req.params.investigationId);
    const { orgId } = req.tenant;
    const { action } = parse(
      z.object({ action: z.enum(["cancel", "approve", "reject"]) }).strict(),
      req.body,
    );
    const filter = {
      _id,
      orgId,
      state: action === "cancel" ? { $in: ["queued", "running"] } : "completed",
    };
    const data =
      action === "cancel"
        ? { state: "cancelled", finishedAt: new Date() }
        : { approval: action === "approve" ? "approved" : "rejected" };
    const record = await findOr404(
      Investigations.findOneAndUpdate(filter, { $set: data }, { new: true }).lean(),
      "Investigation or applicable state not found.",
    );
    await audit(orgId, "Investigation " + action, record.incidentId, req.identity.userId, _id);
    await broadcast(orgId, "incidents");
    res.json(record);
  },
);
incidentRouter.get("/rules", async (req, res) => res.json(await getRules(req.tenant.orgId)));
incidentRouter.put("/rules", requireRole("admin"), async (req, res) => {
  const input = parse(ruleSchema, req.body);
  const { orgId } = req.tenant;
  const record = await Rules.findOneAndUpdate(
    { orgId, kind: input.kind },
    { $set: input, ...(!input.adaptive ? { $unset: { adaptive: "" } } : {}) },
    { upsert: true, new: true },
  ).lean();
  await audit(orgId, "Monitoring rule updated", input.kind, req.identity.userId);
  res.json(record);
});

incidentRouter.get("/incidents/:incidentId/postmortem", async (req, res) => {
  const { format, snapshot } = parse(
    z
      .object({
        format: z.enum(["md", "json"]).default("md"),
        snapshot: z.enum(["current", "resolution"]).default("current"),
      })
      .strict(),
    req.query,
  );
  const { orgId } = req.tenant;
  const incidentId = parse(id, req.params.incidentId);
  const incident = await readIncident(orgId, incidentId);
  const report =
    snapshot === "resolution"
      ? await findOr404(
          Reports.findOne({ orgId, incidentId }).lean(),
          "Resolution snapshot is pending.",
        )
      : await assembleReport(incident);
  if (format === "json") return res.attachment("postmortem.json").json(report.snapshot);
  return res.attachment("postmortem.md").type("text/markdown").send(report.markdown);
});

incidentRouter.get("/analytics", async (req, res) => {
  const { hours, format } = parse(
    z
      .object({
        hours: z.coerce.number().int().min(1).max(2160).default(168),
        format: z.enum(["json", "csv"]).default("json"),
      })
      .strict(),
    req.query,
  );
  const { orgId } = req.tenant;
  const at = withinHours(hours);
  const [incidents, investigations, reliability] = await Promise.all([
    Incidents.find({ orgId, detectedAt: at }).sort({ detectedAt: -1 }).limit(10001).lean(),
    Investigations.aggregate<{ _id: string; count: number; averageMs: number }>([
      { $match: { orgId, createdAt: at } },
      { $group: { _id: "$state", count: { $sum: 1 }, averageMs: { $avg: "$elapsedMs" } } },
    ]),
    dashboard(orgId, { hours: Math.min(hours, 168) }),
  ]);
  const sampled = incidents.length > 10000;
  if (sampled) incidents.pop();
  if (format === "csv")
    return res
      .attachment("sentraops-incidents.csv")
      .type("text/csv")
      .send(
        csv([
          ["ID", "Service", "Severity", "Status", "Detected", "Acknowledged", "Resolved"],
          ...incidents.map((entry) => [
            entry._id,
            entry.serviceName,
            entry.severity,
            entry.status,
            entry.detectedAt.toISOString(),
            entry.acknowledgedAt?.toISOString(),
            entry.resolvedAt?.toISOString(),
          ]),
        ]),
      );
  const dayCounts = new Map<string, number>();
  const start = new Date(at.$gte);
  start.setUTCHours(0, 0, 0, 0);
  for (let date = start.getTime(); date <= Date.now(); date += 86400000)
    dayCounts.set(new Date(date).toISOString().slice(0, 10), 0);
  const severities: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  const impacted = new Map<string, number>();
  for (const entry of incidents) {
    severities[entry.severity]++;
    impacted.set(entry.serviceName, (impacted.get(entry.serviceName) ?? 0) + 1);
    const day = entry.detectedAt.toISOString().slice(0, 10);
    dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
  }
  res.json({
    count: incidents.length,
    sampled,
    severities,
    investigations,
    reliability: reliability.points,
    mttaMinutes: mean(
      incidents.flatMap((entry) =>
        entry.acknowledgedAt
          ? [(entry.acknowledgedAt.getTime() - entry.detectedAt.getTime()) / 60000]
          : [],
      ),
    ),
    mttrMinutes: mean(
      incidents.flatMap((entry) =>
        entry.resolvedAt ? [(entry.resolvedAt.getTime() - entry.detectedAt.getTime()) / 60000] : [],
      ),
    ),
    history: incidents.filter((entry) => entry.resolvedAt).slice(0, 20),
    impacted: [...impacted].sort((a, b) => b[1] - a[1]).slice(0, 10),
    trend: [...dayCounts].map(([at, count]) => ({ at, count })),
  });
});
