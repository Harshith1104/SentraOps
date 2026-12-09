import { Router } from "express";
import { id } from "../../../packages/shared/contracts.js";
import type { DeploymentImpact } from "../../../packages/shared/change.js";
import { Deployments, Incidents, Telemetry } from "./db.js";
import { findOr404, parse } from "./runtime.js";

const minimum = 20;
const windowMs = 30 * 60_000;
type Counts = { requests: number; failures: number; latencyMs: number | null };
const empty: Counts = { requests: 0, failures: 0, latencyMs: null };
const errorRate = (row: Counts) => (row.requests > 0 ? (100 * row.failures) / row.requests : null);

export function compareRelease(before: Counts, after: Counts, commitOnly = false) {
  const baseline = errorRate(before);
  const current = errorRate(after);
  const enough = before.requests >= minimum && after.requests >= minimum && !commitOnly;
  const errorChangePoints =
    enough && baseline !== null && current !== null ? current - baseline : null;
  const latencyChangeMs =
    enough && before.latencyMs !== null && after.latencyMs !== null
      ? after.latencyMs - before.latencyMs
      : null;
  const signals: DeploymentImpact["signals"] = [];
  if (errorChangePoints !== null && errorChangePoints >= 5) signals.push("error_rate");
  if (
    latencyChangeMs !== null &&
    before.latencyMs !== null &&
    latencyChangeMs >= Math.max(50, 0.25 * before.latencyMs)
  )
    signals.push("latency");
  const state: DeploymentImpact["state"] = commitOnly
    ? "commit_only"
    : !enough
      ? "insufficient_data"
      : signals.length
        ? "possible_regression"
        : "no_threshold_crossed";
  return { state, errorChangePoints, latencyChangeMs, signals };
}

export const deploymentImpactRouter = Router();
deploymentImpactRouter.get("/deployments/:deploymentId/impact", async (req, res) => {
  const { orgId } = req.tenant;
  const _id = parse(id, req.params.deploymentId);
  const deployment = await findOr404(Deployments.findOne({ orgId, _id }).lean());
  const cut = deployment.at;
  const beforeStart = new Date(cut.getTime() - windowMs);
  const now = Date.now();
  const afterEnd = new Date(Math.max(cut.getTime(), Math.min(now, cut.getTime() + windowMs)));
  const commitOnly = deployment.source === "github-push";
  const application = {
    orgId,
    appId: deployment.appId,
    environment: deployment.environment,
  };
  const scope = {
    ...application,
    ...(deployment.serviceId ? { serviceId: deployment.serviceId } : {}),
  };
  const eventScope = {
    ...application,
    ...(deployment.serviceId
      ? {
          $or: [{ serviceId: deployment.serviceId }, { serviceId: { $exists: false } }],
        }
      : {}),
  };
  const [counts, incidents, overlappingChanges] = commitOnly
    ? [[], [], []]
    : await Promise.all([
        Telemetry.aggregate<Counts & { _id: "before" | "after" }>([
          {
            $match: {
              ...scope,
              kind: "request",
              at: { $gte: beforeStart, $lt: afterEnd, $lte: new Date(now) },
              statusCode: { $gte: 100, $lte: 599 },
              durationMs: { $gte: 0, $lte: 3_600_000 },
            },
          },
          {
            $group: {
              _id: { $cond: [{ $lt: ["$at", cut] }, "before", "after"] },
              requests: { $sum: 1 },
              failures: { $sum: { $cond: [{ $gte: ["$statusCode", 500] }, 1, 0] } },
              latencyMs: { $avg: "$durationMs" },
            },
          },
        ]).option({ maxTimeMS: 2500 }),
        Incidents.find({ ...scope, detectedAt: { $gte: cut, $lt: afterEnd } })
          .select("title detectedAt")
          .sort({ detectedAt: 1 })
          .limit(10)
          .lean(),
        Deployments.find({
          ...eventScope,
          _id: { $ne: _id },
          source: { $ne: "github-push" },
          at: { $gte: beforeStart, $lt: afterEnd },
        })
          .select("version at")
          .sort({ at: -1 })
          .limit(10)
          .lean(),
      ]);
  const before = counts.find((row) => row._id === "before") ?? empty;
  const after = counts.find((row) => row._id === "after") ?? empty;
  function summary(row: Counts, from: Date, to: Date) {
    return {
      from,
      to,
      requests: row.requests,
      failures: row.failures,
      errorRatePercent: errorRate(row),
      averageLatencyMs: row.latencyMs,
    };
  }
  res.json({
    ...compareRelease(before, after, commitOnly),
    before: summary(before, beforeStart, cut),
    after: summary(after, cut, afterEnd),
    postWindowComplete: now >= cut.getTime() + windowMs,
    minRequests: minimum,
    incidents,
    overlappingChanges,
  });
});
