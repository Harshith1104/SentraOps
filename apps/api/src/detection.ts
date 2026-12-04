import { randomUUID } from "node:crypto";
import { type Rule } from "../../../packages/shared/contracts.js";
import {
  Audit,
  Incidents,
  Rules,
  Services,
  Telemetry,
  Timeline,
  type IncidentRecord,
  type Observation,
} from "./db.js";
import { broadcast, duplicate, queue } from "./runtime.js";
import { isError, percentile } from "./telemetry.js";

const definition: Record<Rule["kind"], [number, number, number, Rule["severity"], string]> = {
  error_rate: [15, 8, 120, "critical", "Elevated error rate"],
  latency: [650, 8, 120, "high", "Elevated request latency"],
  unavailable: [95, 8, 120, "critical", "Service unavailable"],
  heartbeat: [180, 1, 180, "high", "Heartbeat missing"],
  exceptions: [5, 5, 120, "high", "Repeated application exceptions"],
  database: [3, 3, 120, "critical", "Database connectivity failure"],
  volume: [145, 12, 120, "medium", "Abnormal request volume"],
};
export const defaultRules: Rule[] = Object.entries(definition).map(
  ([kind, [threshold, minSamples, windowSeconds, severity]]) => ({
    kind: kind as Rule["kind"],
    threshold,
    minSamples,
    windowSeconds,
    severity,
    cooldownSeconds: 90,
    enabled: true,
  }),
);
export async function getRules(orgId: string) {
  const stored = await Rules.find({ orgId }).lean();
  return defaultRules.map((rule) => stored.find((entry) => entry.kind === rule.kind) ?? rule);
}
type Sample = Pick<Observation, "kind" | "message" | "level" | "durationMs" | "statusCode">;
export function evaluateRule(rule: Rule, samples: Sample[], heartbeatAge: number | null) {
  const requests = samples.filter((entry) => entry.kind === "request");
  const failures = requests.filter(isError).length;
  const errors = samples.filter(
    (entry) => entry.kind === "log" && ["ERROR", "FATAL"].includes(entry.level ?? ""),
  );
  let value: number;
  let count: number;
  switch (rule.kind) {
    case "heartbeat":
      return {
        enough: heartbeatAge !== null,
        breached: heartbeatAge !== null && heartbeatAge >= rule.threshold,
        value: heartbeatAge ?? 0,
        count: heartbeatAge === null ? 0 : 1,
      };
    case "latency":
      value =
        percentile(
          requests.map((entry) => entry.durationMs ?? 0).sort((a, b) => a - b),
          0.95,
        ) ?? 0;
      count = requests.length;
      break;
    case "error_rate":
      value = requests.length ? (failures * 100) / requests.length : 0;
      count = requests.length;
      break;
    case "unavailable": {
      const latest = requests.slice(0, Math.max(rule.minSamples, 12));
      value = latest.length ? (100 * latest.filter(isError).length) / latest.length : 0;
      count = latest.length;
      break;
    }
    case "exceptions":
      value = errors.filter((entry) => /exception|unhandled/i.test(entry.message ?? "")).length;
      count = samples.length;
      break;
    case "database":
      value = errors.filter((entry) =>
        /database|connection pool|db timeout|pool timeout/i.test(entry.message ?? ""),
      ).length;
      count = samples.length;
      break;
    case "volume":
      value = requests.length;
      count = requests.length;
      break;
  }
  return {
    enough: count >= rule.minSamples,
    breached: count >= rule.minSamples && value >= rule.threshold,
    value: Math.round(value * 100) / 100,
    count,
  };
}
export async function detect(orgId: string, serviceIds?: string[]) {
  const services = await Services.find({
    orgId,
    ...(serviceIds ? { _id: { $in: serviceIds } } : {}),
  })
    .limit(500)
    .lean();
  const rules = (await getRules(orgId)).filter((rule) => rule.enabled);
  const now = new Date();
  const maxWindow = Math.max(30, ...rules.map((rule) => rule.windowSeconds));
  let changed = false;
  for (const service of services) {
    const entries = await Telemetry.find({
      orgId,
      serviceId: service._id,
      at: { $gte: new Date(now.getTime() - maxWindow * 1000), $lte: now },
      kind: { $in: ["request", "log"] },
    })
      .sort({ at: -1 })
      .limit(10000)
      .maxTimeMS(4000)
      .select("at kind statusCode durationMs message level")
      .lean();
    const heartbeatAge = service.lastHeartbeat
      ? (now.getTime() - service.lastHeartbeat.getTime()) / 1000
      : null;
    const active = await Incidents.find({ orgId, serviceId: service._id, active: true }).lean();
    for (const entry of active)
      if (now.getTime() - entry.detectedAt.getTime() < 120000) await ensureDetectionHistory(entry);
    const conditions = new Set<string>();
    for (const rule of rules) {
      const result = evaluateRule(
        rule,
        entries.filter((entry) => now.getTime() - entry.at.getTime() <= rule.windowSeconds * 1000),
        heartbeatAge,
      );
      const current = active.find((entry) => entry.kind === rule.kind);
      if (result.breached) {
        conditions.add(rule.kind);
        if (current) {
          if (current.recoveredAt) {
            await Incidents.updateOne(
              { orgId, _id: current._id, active: true },
              { $unset: { recoveredAt: "" } },
            );
            changed = true;
          }
          continue;
        }
        const last = await Incidents.exists({
          orgId,
          serviceId: service._id,
          kind: rule.kind,
          resolvedAt: { $gte: new Date(now.getTime() - rule.cooldownSeconds * 1000) },
        });
        if (last) continue;
        const incidentId = randomUUID();
        const title = definition[rule.kind][4];
        const description =
          "Observed " +
          result.value +
          " against a threshold of " +
          rule.threshold +
          " within a " +
          rule.windowSeconds +
          " second window.";
        let created;
        try {
          created = await Incidents.create({
            _id: incidentId,
            orgId,
            appId: service.appId,
            serviceId: service._id,
            serviceName: service.name,
            environment: service.environment,
            title,
            description,
            kind: rule.kind,
            severity: rule.severity,
            status: "open",
            active: true,
            detectedAt: now,
            sample: { value: result.value, count: result.count, threshold: rule.threshold },
          });
        } catch (error) {
          if (duplicate(error)) continue;
          throw error;
        }
        await ensureDetectionHistory(created);
        changed = true;
      } else if (current && !current.recoveredAt && result.enough) {
        const updated = await Incidents.updateOne(
          { orgId, _id: current._id, active: true, recoveredAt: { $exists: false } },
          { $set: { recoveredAt: now } },
        );
        if (updated.modifiedCount) {
          await Timeline.create({
            orgId,
            incidentId: current._id,
            action: "Signal recovered",
            detail: "The latest observation window is within the configured threshold.",
          });
          changed = true;
        }
      }
    }
    const health =
      conditions.has("heartbeat") || conditions.has("unavailable")
        ? "down"
        : conditions.size
          ? "degraded"
          : service.lastHeartbeat || entries.length
            ? "healthy"
            : "unknown";
    if (service.health !== health) {
      await Services.updateOne({ orgId, _id: service._id }, { $set: { health } });
      changed = true;
    }
  }
  if (changed) await broadcast(orgId, "incidents");
}
async function ensureDetectionHistory(incident: IncidentRecord) {
  const {
    orgId,
    _id: incidentId,
    title,
    description,
    serviceName,
    severity,
    detectedAt,
  } = incident;
  await Promise.all([
    Timeline.updateOne(
      { _id: incidentId, orgId, incidentId },
      { $setOnInsert: { action: "Detected", detail: description, createdAt: detectedAt } },
      { upsert: true },
    ),
    Audit.updateOne(
      { _id: incidentId, orgId, targetId: incidentId },
      {
        $setOnInsert: {
          action: "Incident detected",
          detail: serviceName + " · " + title,
          createdAt: detectedAt,
        },
      },
      { upsert: true },
    ),
  ]);
  if (severity === "critical")
    await queue.add(
      "notify",
      { orgId, incidentId, title: serviceName + " · " + title, dedupe: "critical-" + incidentId },
      { jobId: "notice-" + incidentId },
    );
}
