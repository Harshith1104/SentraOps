import { Router } from "express";
import { can, id, status } from "../../../packages/shared/contracts.js";
import { orderReplay, type Replay, type ReplayEvent } from "../../../packages/shared/replay.js";
import {
  Audit,
  Deployments,
  Incidents,
  Investigations,
  Remediations,
  Telemetry,
  Timeline,
} from "./db.js";
import { findOr404, parse } from "./runtime.js";

const minute = 60_000;
const historyLimit = 200;
const sampleLimit = 1200;
function oldStatus(action: string, detail?: string) {
  if (action !== "Status changed") return undefined;
  const change =
    /^(open|acknowledged|investigating|mitigated|resolved) → (open|acknowledged|investigating|mitigated|resolved)(?: ·|$)/.exec(
      detail ?? "",
    );
  return change ? status.parse(change[2]) : undefined;
}

export const replayRouter = Router();
replayRouter.get("/incidents/:incidentId/replay", async (req, res) => {
  const { orgId, role } = req.tenant;
  const incidentId = parse(id, req.params.incidentId);
  const incident = await findOr404(Incidents.findOne({ orgId, _id: incidentId }).lean());
  const start = incident.detectedAt.getTime();
  const telemetryFrom = new Date(start - 15 * minute);
  const telemetryUntil = new Date(
    Math.min(
      Date.now(),
      start + 6 * 60 * minute,
      incident.resolvedAt ? incident.resolvedAt.getTime() + 5 * minute : Infinity,
    ),
  );
  const scope = { orgId, appId: incident.appId, environment: incident.environment };
  const investigationQuery = Investigations.find({ orgId, incidentId })
    .select("createdAt requestedBy configuration state startedAt finishedAt")
    .sort({ createdAt: 1, _id: 1 })
    .limit(31)
    .lean()
    .exec();
  const reviewQuery = can(role, "admin")
    ? investigationQuery.then((items) =>
        Audit.find({
          orgId,
          targetId: { $in: items.slice(0, 30).map((item) => item._id) },
          action: {
            $in: ["Investigation approve", "Investigation reject", "Investigation cancel"],
          },
        })
          .sort({ createdAt: 1, _id: 1 })
          .limit(31)
          .lean()
          .exec(),
      )
    : Promise.resolve([]);
  const [timeline, releases, investigations, plans, reviews, telemetry] = await Promise.all([
    Timeline.find({ orgId, incidentId })
      .sort({ createdAt: 1, _id: 1 })
      .limit(historyLimit + 1)
      .lean(),
    Deployments.find({
      ...scope,
      source: { $ne: "github-push" },
      $or: [{ serviceId: incident.serviceId }, { serviceId: { $exists: false } }],
      at: { $gte: new Date(start - 60 * minute), $lte: telemetryUntil },
    })
      .select("at version message")
      .sort({ at: 1, _id: 1 })
      .limit(31)
      .lean(),
    investigationQuery,
    Remediations.find({ orgId, incidentId })
      .select("history")
      .sort({ createdAt: 1, _id: 1 })
      .limit(16)
      .lean(),
    reviewQuery,
    Telemetry.find({
      ...scope,
      serviceId: incident.serviceId,
      kind: "request",
      at: { $gte: telemetryFrom, $lte: telemetryUntil },
      statusCode: { $gte: 100, $lte: 599 },
      durationMs: { $gte: 0, $lte: 3_600_000 },
    })
      .select("at statusCode durationMs")
      .sort({ at: 1 })
      .limit(sampleLimit + 1)
      .maxTimeMS(2500)
      .lean(),
  ]);
  const boundedTimeline = timeline.slice(0, historyLimit);
  const recordedCompletions = new Set(
    boundedTimeline
      .filter((item) => item.action === "Investigation completed")
      .map((item) => item._id),
  );
  const events: ReplayEvent[] = boundedTimeline.map((item) => ({
    id: "timeline-" + item._id,
    at: item.createdAt.toISOString(),
    kind: item.action.startsWith("Investigation") ? "investigation" : "incident",
    title: item.action,
    detail: item.detail?.slice(0, 750),
    actorId: item.actorId,
    status:
      item.action === "Detected" ? "open" : (item.status ?? oldStatus(item.action, item.detail)),
    signal:
      item.action === "Detected"
        ? "fault"
        : item.action === "Signal recovered"
          ? "recovered"
          : undefined,
  }));
  if (!events.some((event) => event.status === "open"))
    events.push({
      id: "incident-detected",
      at: incident.detectedAt.toISOString(),
      kind: "incident",
      title: "Incident detected",
      detail: incident.description?.slice(0, 750),
      status: "open",
      signal: "fault",
    });
  if (incident.recoveredAt && !events.some((event) => event.signal === "recovered"))
    events.push({
      id: "incident-recovery",
      at: incident.recoveredAt.toISOString(),
      kind: "incident",
      title: "Signal recovered",
      signal: "recovered",
    });
  if (incident.resolvedAt && !events.some((event) => event.status === "resolved"))
    events.push({
      id: "incident-resolved",
      at: incident.resolvedAt.toISOString(),
      kind: "incident",
      title: "Incident resolved",
      detail: incident.resolution?.slice(0, 750),
      status: "resolved",
    });
  for (const item of releases.slice(0, 30))
    events.push({
      id: "deployment-" + item._id,
      at: item.at.toISOString(),
      kind: "deployment",
      title: "Deployment " + item.version,
      detail: item.message?.slice(0, 750),
      href: "/deployments?record=" + item._id,
    });
  for (const item of investigations.slice(0, 30)) {
    events.push({
      id: "investigation-" + item._id,
      at: item.createdAt.toISOString(),
      kind: "investigation",
      title: "Investigation requested",
      detail: item.configuration,
      actorId: item.requestedBy,
    });
    if (item.startedAt)
      events.push({
        id: "investigation-started-" + item._id,
        at: item.startedAt.toISOString(),
        kind: "investigation",
        title: "Investigation started",
      });
    if (
      item.finishedAt &&
      ["completed", "failed", "cancelled"].includes(item.state) &&
      !recordedCompletions.has(item._id)
    )
      events.push({
        id: "investigation-finished-" + item._id,
        at: item.finishedAt.toISOString(),
        kind: "investigation",
        title: "Investigation " + item.state,
      });
  }
  for (const item of reviews.slice(0, 30))
    events.push({
      id: "review-" + item._id,
      at: item.createdAt.toISOString(),
      kind: "review",
      title: item.action,
      actorId: item.actorId,
      href: "/audit",
    });
  for (const plan of plans.slice(0, 15)) {
    plan.history.forEach((item, index) =>
      events.push({
        id: "remediation-" + plan._id + "-" + String(index).padStart(2, "0"),
        at: item.at.toISOString(),
        kind: "remediation",
        title: "Recovery " + item.state.replaceAll("_", " "),
        remediation: item.state,
        actorId: item.actorId,
        detail: item.detail,
      }),
    );
  }
  const buckets = new Map<
    number,
    { at: Date; _id: string; total: number; failures: number; latency: number }
  >();
  for (const item of telemetry.slice(0, sampleLimit)) {
    const bucketId = Math.floor(item.at.getTime() / minute);
    const bucket = buckets.get(bucketId) ?? {
      at: item.at,
      _id: item._id,
      total: 0,
      failures: 0,
      latency: 0,
    };
    bucket.at = item.at;
    bucket.total++;
    bucket.failures += (item.statusCode ?? 0) >= 500 ? 1 : 0;
    bucket.latency += item.durationMs ?? 0;
    buckets.set(bucketId, bucket);
  }
  for (const [bucketId, item] of buckets)
    events.push({
      id: "requests-" + bucketId,
      at: item.at.toISOString(),
      kind: "telemetry",
      title: "Recorded requests",
      href: "/logs?record=" + item._id,
      requests: {
        total: item.total,
        failures: item.failures,
        meanLatencyMs: item.latency / item.total,
      },
    });
  const telemetryLimited =
    telemetry.length > sampleLimit || telemetryUntil.getTime() === start + 6 * 60 * minute;
  res.json({
    events: orderReplay(events),
    telemetryFrom: telemetryFrom.toISOString(),
    telemetryUntil: telemetryUntil.toISOString(),
    telemetryLimited,
    limited:
      timeline.length > historyLimit ||
      releases.length > 30 ||
      investigations.length > 30 ||
      reviews.length > 30 ||
      plans.length > 15,
  } satisfies Replay);
});
