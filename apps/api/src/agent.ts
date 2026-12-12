import { enqueueWork } from "./durable-jobs.js";
import { performance } from "node:perf_hooks";
import { Router } from "express";
import { z } from "zod";
import { aiTimeoutMs, env } from "../../../packages/config/env.js";
import {
  evidenceSchema,
  id,
  investigationVerification,
  reportSchema,
  type Evidence,
  type ToolActivity,
} from "../../../packages/shared/contracts.js";
import {
  Deployments,
  Incidents,
  Investigations,
  Members,
  Messages,
  Services,
  Telemetry,
  Timeline,
  type IncidentRecord,
  type Observation,
} from "./db.js";
import { aiRequest, retrieve, toKnowledgeEvidence } from "./knowledge.js";
import { impactScope } from "./impact.js";
import { summarize } from "./telemetry.js";
import {
  audit,
  broadcast,
  enforceQuota,
  findOr404,
  HttpError,
  parse,
  redactText,
} from "./runtime.js";

const resultSchema = z.object({
  mode: z.string().max(60),
  report: reportSchema,
  model: z.string().max(200).nullable().optional(),
  verification: investigationVerification.optional(),
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
});
const incidentEvidence = (incident: IncidentRecord): Evidence => ({
  id: "incident:" + incident._id,
  type: "incident",
  title: incident.title + " · " + incident.serviceName,
  content:
    incident.description + (incident.resolution ? " Resolution: " + incident.resolution : ""),
  href: "/incidents/" + incident._id,
});
function observationEvidence(
  event: Pick<
    Observation,
    "_id" | "message" | "level" | "traceId" | "durationMs" | "statusCode" | "kind" | "at"
  >,
): Evidence {
  const type = event.kind === "trace" ? "trace" : event.kind === "log" ? "log" : "metric";
  const stats =
    "HTTP " +
    (event.statusCode ?? "unknown") +
    ", duration " +
    (event.durationMs ?? "unknown") +
    " ms";
  return {
    id: type + ":" + event._id,
    type,
    title: (event.level ?? event.kind) + " · " + event.at.toISOString(),
    content:
      type === "trace" && event.message ? event.message + " · " + stats : (event.message ?? stats),
    href: "/logs?record=" + event._id,
  };
}
export function verifyReport(report: z.infer<typeof reportSchema>, evidence: Evidence[]) {
  const sources = new Map(evidence.map((item) => [item.id, item]));
  if (report.runbooks.some((citation) => sources.get(citation)?.type !== "runbook"))
    throw new HttpError(502, "Invalid runbook citation.");
  for (const hypothesis of report.hypotheses) {
    const citations = [...hypothesis.supporting, ...hypothesis.contradictory];
    if (hypothesis.supporting.some((id) => hypothesis.contradictory.includes(id)))
      throw new HttpError(502, "Conflicting evidence classification.");
    if (!hypothesis.supporting.length || citations.some((citation) => !sources.has(citation)))
      throw new HttpError(502, "Invalid evidence citation.");
    for (const [id, quote] of Object.entries(hypothesis.supportQuotes ?? {})) {
      if (
        !hypothesis.supporting.includes(id) ||
        !sources.get(id)?.content.slice(0, 850).includes(quote)
      )
        throw new HttpError(502, "Invalid supporting excerpt.");
    }
  }
  if (
    report.status === "investigated" &&
    (!report.hypotheses.length ||
      !report.hypotheses.some((item) =>
        item.supporting.some((citation) =>
          ["log", "metric", "trace"].includes(sources.get(citation)?.type ?? ""),
        ),
      ))
  )
    throw new HttpError(502, "Investigation requires direct operational evidence.");
  return report;
}
export async function investigate(orgId: string, investigationId: string, attempt: number) {
  const record = await Investigations.findOneAndUpdate(
    { orgId, _id: investigationId, state: { $in: ["queued", "running"] } },
    {
      $set: { state: "running", mode: env.AI_PROVIDER },
      $min: { startedAt: new Date() },
      $max: { attempts: attempt },
    },
    { new: true },
  ).lean();
  if (!record) {
    const complete = await Investigations.findOne({
      orgId,
      _id: investigationId,
      state: "completed",
    }).lean();
    if (complete)
      await enqueueCompletion(orgId, complete.incidentId, investigationId, complete.requestedBy);
    return;
  }
  const authorized = {
    orgId,
    userId: record.requestedBy,
    role: { $in: ["engineer", "admin", "owner"] as const },
  };
  const permitted = async () => {
    if (!(await Members.exists(authorized)))
      throw new HttpError(403, "Investigator can no longer access this workspace.");
    return !!(await Investigations.exists({
      orgId,
      _id: investigationId,
      state: "running",
      attempts: attempt,
    }));
  };
  async function requestWhileAuthorized(route: "/plan" | "/investigate", payload: unknown) {
    if (env.AI_PROVIDER !== "deterministic")
      await enforceQuota("live-ai-workspace", orgId, env.AI_WORKSPACE_LIVE_REQUESTS_PER_HOUR, 3600);
    const abort = new AbortController();
    let checking = false;
    const poll = setInterval(() => {
      if (checking) return;
      checking = true;
      void permitted()
        .then((allowed) => {
          if (!allowed) abort.abort();
        })
        .catch(() => abort.abort())
        .finally(() => {
          checking = false;
        });
    }, 1000);
    try {
      return await aiRequest(route, payload, aiTimeoutMs, abort.signal);
    } catch (error) {
      if (!(await permitted())) return undefined;
      throw error;
    } finally {
      clearInterval(poll);
    }
  }
  if (!(await permitted())) return;
  const incident = await findOr404(Incidents.findOne({ orgId, _id: record.incidentId }).lean());
  const started = performance.now();
  const evidence: Evidence[] = [];
  const tools: ToolActivity[] = [];
  const at = {
    $gte: new Date(incident.detectedAt.getTime() - 15 * 60000),
    $lte: new Date(Math.min(Date.now(), incident.detectedAt.getTime() + 15 * 60000)),
  };
  const scope = {
    orgId,
    appId: incident.appId,
    serviceId: incident.serviceId,
    environment: incident.environment,
  };
  let traceIds: string[] = [];
  const allowlist: Record<string, () => Promise<Evidence[]>> = {
    get_incident_details: async () => [incidentEvidence(incident)],
    search_application_logs: async () => {
      const logs = await Telemetry.find({
        ...scope,
        at,
        kind: "log",
        level: { $in: ["ERROR", "FATAL", "WARN"] },
      })
        .sort({ at: -1 })
        .limit(8)
        .maxTimeMS(4000)
        .lean();
      traceIds = [
        ...new Set(logs.flatMap((entry) => (entry.traceId ? [entry.traceId] : []))),
      ].slice(0, 3);
      return logs.map((entry) => ({
        ...observationEvidence(entry),
        service: incident.serviceName,
      }));
    },
    get_service_metrics: async () => {
      const items = await Telemetry.find({ ...scope, at, kind: "request" })
        .sort({ at: -1 })
        .limit(300)
        .maxTimeMS(3000)
        .lean();
      const summary = summarize(items);
      return items.length
        ? [
            {
              id: "metric:" + items[0]._id,
              type: "metric",
              title: "Request sample near detection",
              content: JSON.stringify(summary),
              href: "/logs?record=" + items[0]._id,
            },
          ]
        : [];
    },
    get_recent_deployments: async () => {
      const deployments = await Deployments.find({
        orgId,
        appId: incident.appId,
        environment: incident.environment,
        $or: [{ serviceId: incident.serviceId }, { serviceId: { $exists: false } }],
        at: { $gte: new Date(incident.detectedAt.getTime() - 86400000), $lte: incident.detectedAt },
        source: { $ne: "github-push" },
      })
        .sort({ at: -1 })
        .limit(3)
        .maxTimeMS(3000)
        .lean();
      return deployments.map((entry) => ({
        id: "deployment:" + entry._id,
        type: "deployment",
        title: entry.version,
        content:
          entry.at.toISOString() +
          " · " +
          entry.message +
          " · " +
          entry.files.slice(0, 8).join(", "),
        href: "/deployments?record=" + entry._id,
      }));
    },
    get_service_health: async () => {
      const service = await Services.findOne({
        _id: incident.serviceId,
        orgId,
        appId: incident.appId,
        environment: incident.environment,
      }).lean();
      if (!service) return [];
      const { graph } = await impactScope(orgId, [service]);
      const dependency = new Set(graph.dependencies.reached);
      const related = [...new Set([...dependency, ...graph.dependents.reached])].map((id) =>
        graph.services.get(id)!,
      );
      const impaired = (entry: (typeof related)[number]) =>
        ["down", "degraded"].includes(entry.health);
      const adjacent = [
        ...related.filter(impaired),
        ...related.filter((entry) => !impaired(entry)),
      ].slice(0, 5);
      const context = [service, ...adjacent].map((entry) => {
        return {
          id: "service:" + entry._id,
          type: "service" as const,
          title: entry.name,
          content:
            (entry._id === service._id
              ? "Affected service. "
              : dependency.has(entry._id)
                ? "Reachable declared dependency. "
                : "Potential dependent from topology. ") +
            "Current health " +
            entry.health +
            ". Last heartbeat: " +
            (entry.lastHeartbeat?.toISOString() ?? "none"),
          href: "/services?record=" + entry._id,
        };
      });
      const dependencyNames = new Map(
        adjacent
          .filter((entry) => dependency.has(entry._id) && impaired(entry))
          .map((entry) => [entry._id, entry.name]),
      );
      if (!dependencyNames.size) return context;
      const relatedLogs = await Telemetry.find({
        orgId,
        environment: scope.environment,
        at,
        serviceId: { $in: [...dependencyNames.keys()] },
        kind: "log",
        level: { $in: ["ERROR", "FATAL"] },
      })
        .sort({ at: -1 })
        .limit(3)
        .maxTimeMS(2000)
        .lean();
      return [
        ...context,
        ...relatedLogs.map((entry) => ({
          ...observationEvidence(entry),
          service: dependencyNames.get(entry.serviceId),
        })),
      ];
    },
    search_runbooks: async () =>
      (
        await retrieve(
          orgId,
          [
            ...evidence
              .filter((item) => item.type === "log")
              .slice(0, 2)
              .map((item) => item.content),
            incident.title,
            incident.serviceName,
          ].join(" "),
          4,
          undefined,
          { service: incident.serviceName, environment: incident.environment },
        )
      ).items.map(toKnowledgeEvidence),
    search_similar_incidents: async () =>
      (
        await Incidents.find({
          orgId,
          appId: incident.appId,
          _id: { $ne: incident._id },
          kind: incident.kind,
          environment: incident.environment,
          status: "resolved",
        })
          .sort({ resolvedAt: -1 })
          .limit(3)
          .maxTimeMS(3000)
          .lean()
      ).map(incidentEvidence),
    get_trace_details: async () => {
      if (!traceIds.length) return [];
      const traceScope = { orgId, environment: scope.environment, traceId: { $in: traceIds }, at };
      const spans = await Telemetry.find({ ...traceScope, kind: "trace" })
        .sort({ at: -1 })
        .limit(4)
        .maxTimeMS(3000)
        .lean();
      const relatedIds = [...new Set(spans.map((span) => span.serviceId))].filter(
        (id) => id !== scope.serviceId,
      );
      if (!relatedIds.length)
        return spans.map((entry) => ({
          ...observationEvidence(entry),
          service: incident.serviceName,
        }));
      const [services, logs] = await Promise.all([
        Services.find({ orgId, environment: scope.environment, _id: { $in: relatedIds } })
          .select("name")
          .lean(),
        Telemetry.find({
          ...traceScope,
          serviceId: { $in: relatedIds },
          kind: "log",
          level: { $in: ["ERROR", "FATAL", "WARN"] },
        })
          .sort({ at: -1 })
          .limit(3)
          .maxTimeMS(2000)
          .lean(),
      ]);
      const names = new Map(services.map((service) => [service._id, service.name]));
      names.set(scope.serviceId, incident.serviceName);
      return [...spans, ...logs].flatMap((entry) => {
        const service = names.get(entry.serviceId);
        return service ? [{ ...observationEvidence(entry), service }] : [];
      });
    },
  };
  const configuration = record.configuration ?? "agentic";
  let plan =
    configuration === "standalone"
      ? ["get_incident_details", "search_application_logs", "get_service_metrics"]
      : configuration === "rag"
        ? [
            "get_incident_details",
            "search_application_logs",
            "get_service_metrics",
            "search_runbooks",
          ]
        : Object.keys(allowlist).slice(0, 8);
  let planningTokens = { inputTokens: 0, outputTokens: 0 };
  if (["agentic", "hybrid"].includes(configuration) && env.AI_PROVIDER !== "deterministic") {
    const allowedTools = Object.keys(allowlist).filter((name) => name !== "get_incident_details");
    const planned = await requestWhileAuthorized("/plan", {
      title: redactText(incident.title),
      service: incident.serviceName,
      kind: incident.kind,
      evidence: [],
      configuration,
    });
    if (planned === undefined) return;
    const selected = z
      .object({
        tools: z.array(z.string()).min(1).max(7),
        mode: z.string(),
        inputTokens: z.number().int().nonnegative().optional(),
        outputTokens: z.number().int().nonnegative().optional(),
      })
      .parse(planned);
    if (selected.tools.some((tool) => !allowedTools.includes(tool)))
      throw new HttpError(502, "Tool plan exceeded the read-only allowlist.");
    const chosen = new Set(selected.tools);
    chosen.add("search_application_logs");
    chosen.add("get_service_metrics");
    if (configuration === "hybrid") {
      for (const tool of [
        "get_trace_details",
        "get_recent_deployments",
        "get_service_health",
        "search_runbooks",
      ])
        chosen.add(tool);
    }
    plan = Object.keys(allowlist).filter(
      (tool) => tool === "get_incident_details" || chosen.has(tool),
    );
    planningTokens = {
      inputTokens: selected.inputTokens ?? 0,
      outputTokens: selected.outputTokens ?? 0,
    };
  }
  const collectionStarted = performance.now();
  const evidenceIds = new Set<string>();
  for (const tool of plan) {
    if (performance.now() - collectionStarted > 15000)
      throw new HttpError(504, "Evidence collection timed out.");
    if (!(await permitted())) return;
    const before = performance.now();
    const results = await allowlist[tool]();
    for (const entry of results) {
      if (!evidenceIds.has(entry.id) && evidence.length < 36) {
        evidenceIds.add(entry.id);
        evidence.push(
          evidenceSchema.parse({
            ...entry,
            title: redactText(entry.title).slice(0, 250),
            content: redactText(entry.content).slice(0, 2500),
            ...(entry.service ? { service: redactText(entry.service).slice(0, 120) } : {}),
          }),
        );
      }
    }
    tools.push({ tool, count: results.length, durationMs: Math.round(performance.now() - before) });
    await Investigations.updateOne(
      { orgId, _id: investigationId, state: "running", attempts: attempt },
      { $set: { tools } },
    );
    await broadcast(orgId, "incidents");
  }
  if (!(await permitted())) return;
  const generated = await requestWhileAuthorized("/investigate", {
    title: incident.title,
    service: incident.serviceName,
    kind: incident.kind,
    evidence,
    configuration,
  });
  if (generated === undefined || !(await permitted())) return;
  const output = resultSchema.parse(generated);
  const report = verifyReport(output.report, evidence);
  if (configuration === "hybrid" && output.mode !== "deterministic") {
    for (const hypothesis of report.hypotheses) {
      const direct = hypothesis.supporting.filter((id) =>
        evidence.some((item) => item.id === id && ["log", "metric", "trace"].includes(item.type)),
      );
      const mechanism = direct.some((id) =>
        evidence.some((item) => item.id === id && ["log", "trace"].includes(item.type)),
      );
      if (!mechanism || direct.some((id) => !hypothesis.supportQuotes?.[id]))
        throw new HttpError(502, "Hybrid report requires operational source excerpts.");
    }
  }
  const completed = await Investigations.updateOne(
    { orgId, _id: investigationId, state: "running", attempts: attempt },
    {
      $set: {
        state: "completed",
        finishedAt: new Date(),
        mode: output.mode,
        configuration,
        model: output.model ?? undefined,
        verification: output.verification,
        evidence,
        tools,
        report,
        elapsedMs: Math.round(performance.now() - started),
        inputTokens:
          output.inputTokens === undefined
            ? undefined
            : output.inputTokens + planningTokens.inputTokens,
        outputTokens:
          output.outputTokens === undefined
            ? undefined
            : output.outputTokens + planningTokens.outputTokens,
      },
    },
  );
  if (completed.modifiedCount)
    await enqueueCompletion(orgId, incident._id, investigationId, record.requestedBy);
}
async function enqueueCompletion(
  orgId: string,
  incidentId: string,
  investigationId: string,
  userId: string,
) {
  await Timeline.updateOne(
    { _id: investigationId, orgId, incidentId },
    {
      $setOnInsert: {
        action: "Investigation completed",
        detail: "Evidence report is ready for engineer review.",
      },
    },
    { upsert: true },
  );
  await enqueueWork(
    "notify",
    {
      orgId,
      incidentId,
      userId,
      title: "Investigation ready for review",
      dedupe: "investigation-" + investigationId,
    },
    { jobId: "notice-investigation-" + investigationId },
  );
  await broadcast(orgId, "incidents");
}

export const assistantRouter = Router();
assistantRouter.get("/assistant/threads", async (req, res) => {
  const { orgId } = req.tenant;
  const userId = req.identity.userId;
  const lastQuestions = await Messages.aggregate<{ _id: string; title: string; updatedAt: Date }>([
    { $match: { orgId, userId, role: "user" } },
    { $sort: { createdAt: -1 } },
    { $limit: 3000 },
    {
      $group: {
        _id: "$threadId",
        title: { $first: { $substrCP: ["$text", 0, 60] } },
        updatedAt: { $first: "$createdAt" },
      },
    },
    { $sort: { updatedAt: -1 } },
    { $limit: 30 },
  ]).option({ maxTimeMS: 5000 });
  res.json(lastQuestions);
});
assistantRouter.get("/assistant", async (req, res) => {
  const { threadId } = parse(z.object({ threadId: id }).strict(), req.query);
  const items = await Messages.find({
    orgId: req.tenant.orgId,
    userId: req.identity.userId,
    threadId,
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.json(items.reverse());
});
assistantRouter.post("/assistant", async (req, res) => {
  const { threadId, question, incidentId } = parse(
    z
      .object({
        threadId: id,
        question: z.string().trim().min(3).max(1200),
        incidentId: id.optional(),
      })
      .strict(),
    req.body,
  );
  const { orgId } = req.tenant;
  const userId = req.identity.userId;
  await enforceQuota("assistant", orgId + ":" + userId, 10);
  if (env.AI_PROVIDER !== "deterministic")
    await enforceQuota("live-ai-workspace", orgId, env.AI_WORKSPACE_LIVE_REQUESTS_PER_HOUR, 3600);
  const stream = req
    .get("accept")
    ?.split(",")
    .some((value) => value.trim() === "text/event-stream");
  const event = (name: string, data: unknown) => {
    if (stream && !res.destroyed)
      res.write("event: " + name + "\ndata: " + JSON.stringify(data) + "\n\n");
  };
  const abort = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) abort.abort();
  };
  res.once("close", onClose);
  if (stream) {
    res.set({
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    });
    res.flushHeaders();
    event("progress", { message: "Gathering workspace evidence…" });
  }
  try {
    const previous = await Messages.find({ orgId, userId, threadId })
      .sort({ createdAt: -1 })
      .limit(6)
      .select("role text")
      .lean();
    const selected = incidentId
      ? await findOr404(Incidents.findOne({ orgId, _id: incidentId }).lean())
      : null;
    const since = new Date(Date.now() - 86400000);
    const recent = await Incidents.find({ orgId, detectedAt: { $gte: since } })
      .sort({ detectedAt: -1 })
      .limit(12)
      .lean();
    const evidence = [
      ...new Map(
        [...(selected ? [selected] : []), ...recent].map((item) => [
          item._id,
          incidentEvidence(item),
        ]),
      ).values(),
    ];
    const requests = await Telemetry.aggregate<{ _id: string; count: number; failures: number }>([
      {
        $match: {
          orgId,
          kind: "request",
          at: { $gte: since },
          ...(selected ? { serviceId: selected.serviceId } : {}),
        },
      },
      {
        $group: {
          _id: "$serviceId",
          count: { $sum: 1 },
          failures: { $sum: { $cond: [{ $gte: ["$statusCode", 500] }, 1, 0] } },
        },
      },
      { $addFields: { errorRate: { $divide: ["$failures", "$count"] } } },
      { $sort: { errorRate: -1, count: -1 } },
      { $limit: 8 },
    ]).option({ maxTimeMS: 6000 });
    const names = await Services.find({ orgId, _id: { $in: requests.map((entry) => entry._id) } })
      .select("name")
      .lean();
    for (const item of requests) {
      const service = names.find((name) => name._id === item._id);
      if (service)
        evidence.push({
          id: "metric:" + item._id,
          type: "metric",
          title: service.name,
          content:
            item.failures +
            " server errors across " +
            item.count +
            " requests in the last 24 hours (" +
            ((100 * item.failures) / item.count).toFixed(2) +
            "%).",
          href: "/observability?serviceId=" + item._id,
        });
    }
    if (selected) {
      const latest = await Investigations.findOne({
        orgId,
        incidentId: selected._id,
        state: "completed",
      })
        .sort({ createdAt: -1 })
        .lean();
      if (latest?.evidence)
        evidence.push(...latest.evidence.filter((item) => item.type !== "incident").slice(0, 8));
      const history = await Incidents.find({
        orgId,
        kind: selected.kind,
        status: "resolved",
        _id: { $ne: selected._id },
      })
        .limit(4)
        .lean();
      evidence.push(
        ...history
          .filter((item) => !evidence.some((entry) => entry.id === "incident:" + item._id))
          .map(incidentEvidence),
      );
      const current = await Deployments.find({
        orgId,
        appId: selected.appId,
        environment: selected.environment,
        source: { $ne: "github-push" },
        at: { $gte: new Date(selected.detectedAt.getTime() - 86400000), $lte: selected.detectedAt },
      })
        .sort({ at: -1 })
        .limit(3)
        .maxTimeMS(3000)
        .lean();
      for (const entry of current)
        evidence.push({
          id: "deployment:" + entry._id,
          type: "deployment",
          title: entry.version,
          content: entry.at.toISOString() + " · " + entry.message,
          href: "/deployments?record=" + entry._id,
        });
    }
    evidence.push(...(await retrieve(orgId, question, 4)).items.map(toKnowledgeEvidence));
    const safeEvidence = [...new Map(evidence.map((item) => [item.id, item])).values()]
      .slice(0, 36)
      .map((item) => ({
        ...item,
        title: redactText(item.title).slice(0, 250),
        content: redactText(item.content).slice(0, 1800),
      }));
    const clean = redactText(question);
    abort.signal.throwIfAborted();
    event("progress", { message: "Analyzing the collected evidence…" });
    const data = z
      .object({
        answer: z.string().max(5000),
        mode: z.string().max(60),
        citations: z.array(z.string()).max(36),
      })
      .parse(
        await aiRequest(
          "/assistant",
          {
            question: clean,
            history: previous.reverse().map(({ role, text }) => ({ role, text })),
            evidence: safeEvidence,
          },
          aiTimeoutMs,
          abort.signal,
        ),
      );
    if (data.citations.some((citation) => !safeEvidence.some((item) => item.id === citation)))
      throw new HttpError(502, "Assistant returned an invalid citation.");
    abort.signal.throwIfAborted();
    if (!(await Members.exists({ orgId, userId })))
      throw new HttpError(403, "Workspace access changed.");
    const sources = safeEvidence.filter((item) => data.citations.includes(item.id));
    const [, response] = await Messages.create([
      { orgId, userId, threadId, role: "user", text: clean },
      {
        orgId,
        userId,
        threadId,
        role: "assistant",
        text: redactText(data.answer),
        mode: data.mode,
        evidence: sources,
      },
    ]);
    await audit(
      orgId,
      "Assistant answered",
      "Cited " + sources.length + " sources",
      userId,
      threadId,
    );
    if (stream) {
      const characters = Array.from(response.text);
      for (let offset = 0; offset < characters.length; offset += 220)
        event("text", { text: characters.slice(offset, offset + 220).join("") });
      event("complete", { _id: response._id, evidence: sources });
      res.end();
    } else res.json(response);
  } catch (error) {
    if (!stream) throw error;
    event("error", {
      message:
        error instanceof HttpError
          ? error.message
          : "An evidence-backed response could not be completed.",
    });
    if (!res.destroyed) res.end();
  } finally {
    res.off("close", onClose);
  }
});
