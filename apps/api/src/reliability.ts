import { Router } from "express";
import { z } from "zod";
import { environment, id } from "../../../packages/shared/contracts.js";
import {
  objectiveInput,
  objectiveUpdate,
  type BurnSignal,
  type ObjectiveSettings,
  type ReliabilityWindow,
} from "../../../packages/shared/reliability.js";
import { requireRole } from "./auth.js";
import {
  Incidents,
  Objectives,
  ReliabilityEpisodes,
  Services,
  Telemetry,
  type ObjectiveRecord,
} from "./db.js";
import {
  audit,
  broadcast,
  duplicate,
  findOr404,
  HttpError,
  logger,
  notify,
  parse,
} from "./runtime.js";

const minute = 60_000;
const objectiveLimit = 24;
const burnPairs = [
  { name: "fast", short: 5, long: 60, threshold: 14.4 },
  { name: "slow", short: 30, long: 360, threshold: 6 },
] as const;
const burnMinutes = [5, 30, 60, 360] as const;
type CountRow = { _id: number | null; total: number; bad: number } & Record<
  `total${number}` | `bad${number}`,
  number
>;

export function measureSlo(
  minutes: number,
  total: number,
  bad: number,
  targetPercent: number,
  minSamples: number,
): ReliabilityWindow {
  const allowedBad = total >= minSamples ? (total * (100 - targetPercent)) / 100 : null;
  return {
    minutes,
    total,
    bad,
    sliPercent: allowedBad === null ? null : (100 * (total - bad)) / total,
    allowedBad,
    budgetConsumed: allowedBad === null ? null : bad / allowedBad,
    remainingBad: allowedBad === null ? null : Math.max(0, allowedBad - bad),
    burnRate: allowedBad === null ? null : bad / allowedBad,
  };
}

export function burnState(
  short: number | null,
  long: number | null,
  threshold: number,
): BurnSignal["state"] {
  if (short === null || long === null) return "insufficient";
  return short >= threshold && long >= threshold ? "breached" : "normal";
}

function observationScope(objective: ObjectiveRecord) {
  return {
    orgId: objective.orgId,
    appId: objective.appId,
    serviceId: objective.serviceId,
    environment: objective.environment,
  };
}

async function measure(objective: ObjectiveRecord, now: Date, includeTrend: boolean) {
  const windowMinutes = 60 * objective.windowHours;
  const from = new Date(
    Math.max(
      objective.effectiveAt.getTime(),
      now.getTime() - minute * (includeTrend ? windowMinutes : Math.min(windowMinutes, 360)),
    ),
  );
  const bucketMs = Math.max(minute, Math.ceil((now.getTime() - from.getTime()) / 12));
  const latency = objective.indicator === "latency";
  const field = latency ? "durationMs" : "statusCode";
  const bad = latency
    ? { $gt: ["$durationMs", objective.latencyMs] }
    : { $gte: ["$statusCode", 500] };
  const rollingCounts = Object.fromEntries(
    burnMinutes
      .filter((part) => part <= windowMinutes)
      .flatMap((duration) => {
        const recent = { $gte: ["$at", new Date(now.getTime() - duration * minute)] };
        return [
          ["total" + duration, { $sum: { $cond: [recent, 1, 0] } }],
          ["bad" + duration, { $sum: { $cond: [{ $and: [recent, bad] }, 1, 0] } }],
        ];
      }),
  );
  const buckets = await Telemetry.aggregate<CountRow>([
    {
      $match: {
        ...observationScope(objective),
        kind: "request",
        at: { $gte: from, $lte: now },
        [field]: latency ? { $gte: 0, $lte: 3_600_000 } : { $gte: 100, $lte: 599 },
      },
    },
    {
      $group: {
        ...rollingCounts,
        _id: includeTrend
          ? { $min: [11, { $floor: { $divide: [{ $subtract: ["$at", from] }, bucketMs] } }] }
          : null,
        total: { $sum: 1 },
        bad: { $sum: { $cond: [bad, 1, 0] } },
      },
    },
  ]).option({ maxTimeMS: 2500 });
  const window = (minutes: number, total: number, failures: number) =>
    measureSlo(minutes, total, failures, objective.targetPercent, objective.minSamples);
  const sum = (field: keyof CountRow) =>
    buckets.reduce((total, item) => total + (item[field] ?? 0), 0);
  const burn = (duration: number) =>
    window(duration, sum(`total${duration}`), sum(`bad${duration}`));
  const signals: BurnSignal[] = burnPairs.map((pair) => {
    const short = burn(pair.short);
    const long = burn(pair.long);
    return {
      name: pair.name,
      threshold: pair.threshold,
      short,
      long,
      state:
        pair.long > windowMinutes
          ? "outside_window"
          : burnState(short.burnRate, long.burnRate, pair.threshold),
    };
  });
  const byBucket = new Map(buckets.map((bucket) => [bucket._id, bucket]));
  const trend = includeTrend
    ? Array.from(
        {
          length: Math.min(12, Math.max(1, Math.ceil((now.getTime() - from.getTime()) / bucketMs))),
        },
        (_, index) => ({
          at: new Date(from.getTime() + index * bucketMs),
          sample: window(
            bucketMs / minute,
            byBucket.get(index)?.total ?? 0,
            byBucket.get(index)?.bad ?? 0,
          ),
        }),
      )
    : [];
  return { from, summary: window(windowMinutes, sum("total"), sum("bad")), signals, trend };
}

export async function checkReliability(orgId: string) {
  const objectives = await Objectives.find({ orgId, alertsEnabled: true })
    .limit(objectiveLimit)
    .lean();
  for (const objective of objectives) {
    try {
      await checkObjective(objective);
    } catch (error) {
      logger.warn(
        { orgId, objectiveId: objective._id, err: error },
        "Reliability evaluation failed",
      );
    }
  }
}

async function checkObjective(objective: ObjectiveRecord) {
  const { orgId, _id: objectiveId, revision } = objective;
  const now = new Date();
  const { signals } = await measure(objective, now, false);
  const active = { orgId, objectiveId, revision, active: true };
  const signal = signals.find((item) => item.state === "breached");
  if (!signal) {
    const measured = signals.filter((item) => item.state !== "outside_window");
    if (measured.every((item) => item.state === "normal")) {
      const result = await ReliabilityEpisodes.updateOne(
        { ...active, lastEvaluatedAt: { $lte: now } },
        { $set: { active: false, closedAt: now, lastEvaluatedAt: now } },
      );
      if (result.modifiedCount) await broadcast(orgId, "incidents");
    }
    return;
  }
  if (!(await Objectives.exists({ orgId, _id: objectiveId, revision, alertsEnabled: true })))
    return;
  const related = await Incidents.findOne({
    ...observationScope(objective),
    active: true,
    detectedAt: { $gte: new Date(now.getTime() - signal.long.minutes * minute) },
  })
    .sort({ detectedAt: -1 })
    .select("_id")
    .lean();
  let episode;
  try {
    episode = await ReliabilityEpisodes.findOneAndUpdate(
      active,
      {
        $max: { lastEvaluatedAt: now },
        $setOnInsert: {
          openedAt: now,
          shortMinutes: signal.short.minutes,
          longMinutes: signal.long.minutes,
          shortBurn: signal.short.burnRate,
          longBurn: signal.long.burnRate,
          ...(related ? { incidentId: related._id } : {}),
        },
      },
      { upsert: true, returnDocument: "after" },
    ).lean();
  } catch (error) {
    if (!duplicate(error)) throw error;
    return;
  }
  if (!episode || episode.delivered) return;
  await notify(
    orgId,
    "SLO burn alert · " + objective.name,
    "slo-" + episode._id,
    episode.incidentId,
  );
  await ReliabilityEpisodes.updateOne(
    { ...active, _id: episode._id },
    { $set: { delivered: true } },
  );
  await broadcast(orgId, "incidents");
}

export const reliabilityRouter = Router();
reliabilityRouter.get("/reliability/objectives", async (req, res) => {
  const query = parse(z.object({ environment: environment.optional() }).strict(), req.query);
  res.json(
    await Objectives.find({ orgId: req.tenant.orgId, ...query })
      .sort({ name: 1, _id: 1 })
      .limit(objectiveLimit)
      .lean(),
  );
});

reliabilityRouter.post("/reliability/objectives", requireRole("engineer"), async (req, res) => {
  const { orgId } = req.tenant;
  const input = parse(objectiveInput, req.body);
  const service = await findOr404(Services.findOne({ orgId, _id: input.serviceId }).lean());
  if ((await Objectives.countDocuments({ orgId })) >= objectiveLimit)
    throw new HttpError(409, "This workspace has reached its objective limit.");
  const objective = await Objectives.create({
    ...input,
    orgId,
    appId: service.appId,
    environment: service.environment,
    serviceName: service.name,
    revision: 1,
    effectiveAt: new Date(),
  });
  await audit(
    orgId,
    "Reliability objective created",
    objective.name,
    req.identity.userId,
    objective._id,
  );
  res.status(201).json(objective);
});

reliabilityRouter.put(
  "/reliability/objectives/:objectiveId",
  requireRole("engineer"),
  async (req, res) => {
    const { orgId } = req.tenant;
    const _id = parse(id, req.params.objectiveId);
    const { revision, ...settings } = parse(objectiveUpdate, req.body);
    const exists = await findOr404(Objectives.findOne({ orgId, _id }).select("revision").lean());
    if (exists.revision !== revision)
      throw new HttpError(409, "The objective has changed. Refresh before editing.");
    const now = new Date();
    const updated = await Objectives.findOneAndUpdate(
      { orgId, _id, revision },
      { $set: { ...settings, effectiveAt: now }, $inc: { revision: 1 } },
      { returnDocument: "after" },
    ).lean();
    if (!updated) throw new HttpError(409, "The objective has changed. Refresh before editing.");
    await ReliabilityEpisodes.updateMany(
      { orgId, objectiveId: _id, active: true, revision: { $lt: updated.revision } },
      { $set: { active: false, closedAt: now } },
    );
    await audit(orgId, "Reliability objective revised", updated.name, req.identity.userId, _id);
    res.json(updated);
  },
);

reliabilityRouter.get("/reliability/objectives/:objectiveId", async (req, res) => {
  const { orgId } = req.tenant;
  const _id = parse(id, req.params.objectiveId);
  const objective = await findOr404(Objectives.findOne({ orgId, _id }).lean());
  const measuredAt = new Date();
  const [snapshot, episodes, incidents] = await Promise.all([
    measure(objective, measuredAt, true),
    ReliabilityEpisodes.find({ orgId, objectiveId: _id })
      .sort({ openedAt: -1, _id: -1 })
      .limit(25)
      .lean(),
    Incidents.find({
      ...observationScope(objective),
      detectedAt: {
        $gte: new Date(measuredAt.getTime() - 60 * minute * objective.windowHours),
        $lte: measuredAt,
      },
    })
      .sort({ detectedAt: -1 })
      .limit(10)
      .select("title status detectedAt")
      .lean(),
  ]);
  res.json({ objective, measuredAt, ...snapshot, episodes, incidents });
});

export const simulatedObjective: ObjectiveSettings = {
  name: "Inventory request availability",
  indicator: "availability",
  latencyMs: null,
  targetPercent: 99,
  windowHours: 24,
  minSamples: 8,
  alertsEnabled: true,
};
