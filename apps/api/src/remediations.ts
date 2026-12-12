import { enqueueWork } from "./durable-jobs.js";
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { env } from "../../../packages/config/env.js";
import { id } from "../../../packages/shared/contracts.js";
import {
  remediationDecision,
  remediationInput,
  type RemediationState,
} from "../../../packages/shared/remediation.js";
import { makeSamples } from "../../../demo/sample-application/scenarios.js";
import { requireRole } from "./auth.js";
import {
  Apps,
  Incidents,
  Investigations,
  Members,
  Orgs,
  Remediations,
  Services,
  Telemetry,
  type RemediationRecord,
} from "./db.js";
import { audit, broadcast, duplicate, findOr404, hash, HttpError, parse } from "./runtime.js";
import { enqueueTelemetry } from "./telemetry.js";

const requestCount = 32;
const proposalTtlMs = 5 * 60_000;
const beforeExecution: RemediationState[] = [
  "proposed",
  "validated",
  "awaiting_approval",
  "approved",
];
const terminalStates = new Set<RemediationState>(["succeeded", "failed", "rejected", "cancelled"]);

export function remediationBinding(
  plan: Pick<
    RemediationRecord,
    | "_id"
    | "orgId"
    | "incidentId"
    | "investigationId"
    | "serviceId"
    | "appId"
    | "action"
    | "parameters"
    | "expiresAt"
  >,
) {
  return hash(
    JSON.stringify([
      plan._id,
      plan.orgId,
      plan.incidentId,
      plan.investigationId,
      plan.appId,
      plan.serviceId,
      plan.action,
      plan.parameters.healthyRequests,
      plan.expiresAt.toISOString(),
    ]),
  );
}

export function canDecide(
  state: RemediationState,
  action: "validate" | "approve" | "reject" | "cancel",
  expiresAt: Date,
  now: Date,
) {
  if (action === "cancel") return beforeExecution.includes(state);
  if (expiresAt <= now) return false;
  return action === "validate" ? state === "proposed" : state === "awaiting_approval";
}

function buildRecovery(plan: RemediationRecord) {
  return makeSamples(
    plan.serviceId,
    plan.serviceName,
    plan.startedAt!.getTime(),
    plan.parameters.healthyRequests,
    "recovery",
  ).map((event, index) => {
    const key = hash(plan._id + ":" + index);
    return {
      ...event,
      eventId:
        key.slice(0, 8) +
        "-" +
        key.slice(8, 12) +
        "-4" +
        key.slice(13, 16) +
        "-8" +
        key.slice(17, 20) +
        "-" +
        key.slice(20, 32),
    };
  });
}

async function eligible(orgId: string, incidentId: string) {
  if (env.DEMO_ENABLED !== "true") throw new HttpError(403, "Demo recovery is disabled.");
  const [workspace, incident] = await Promise.all([
    Orgs.exists({ _id: orgId, demo: true, createdAt: { $gte: new Date(Date.now() - 3600000) } }),
    Incidents.findOne({ orgId, _id: incidentId, active: true }).lean(),
  ]);
  if (!workspace)
    throw new HttpError(403, "Recovery actions require an active simulated workspace.");
  if (!incident) throw new HttpError(404, "Active incident is unavailable.");
  const [application, service] = await Promise.all([
    Apps.exists({ orgId, _id: incident.appId, demo: true }),
    Services.exists({
      orgId,
      _id: incident.serviceId,
      appId: incident.appId,
      environment: incident.environment,
    }),
  ]);
  if (!application || !service)
    throw new HttpError(403, "This service is outside the simulated application.");
  return incident;
}

async function enqueueExecution(orgId: string, remediationId: string) {
  await enqueueWork(
    "remediate",
    { orgId, remediationId },
    { jobId: "remediate-" + remediationId, priority: 5 },
  );
}
async function enqueueVerification(orgId: string, remediationId: string) {
  await enqueueWork(
    "verify-remediation",
    { orgId, remediationId },
    {
      jobId: "verify-remediation-" + remediationId,
      delay: 700,
      attempts: 8,
      retryMs: 1000,
      priority: 5,
    },
  );
}

async function recordState(
  plan: RemediationRecord,
  next: RemediationState,
  at: Date,
  actorId?: string,
  detail?: string,
  extra?: Partial<RemediationRecord>,
  history: RemediationRecord["history"] = [],
) {
  const updated = await Remediations.findOneAndUpdate(
    {
      orgId: plan.orgId,
      _id: plan._id,
      state: plan.state,
      binding: plan.binding,
      ...(["awaiting_approval", "approved", "executing"].includes(next)
        ? { expiresAt: { $gt: new Date() } }
        : {}),
    },
    {
      $set: {
        ...extra,
        state: next,
        active: !terminalStates.has(next),
        occupied: !terminalStates.has(next) || next === "succeeded",
      },
      $push: { history: { $each: [...history, { state: next, at, actorId, detail }] } },
    },
    { returnDocument: "after" },
  ).lean();
  if (updated) {
    await audit(
      plan.orgId,
      "Remediation " + next.replaceAll("_", " "),
      detail ?? plan.action,
      actorId,
      plan.incidentId,
    );
    await broadcast(plan.orgId, "incidents");
  }
  return updated;
}

export const remediationsRouter = Router();
remediationsRouter.get("/incidents/:incidentId/remediations", async (req, res) => {
  const { orgId } = req.tenant;
  const incidentId = parse(id, req.params.incidentId);
  await findOr404(Incidents.findOne({ orgId, _id: incidentId }).select("_id").lean());
  res.json(
    await Remediations.find({ orgId, incidentId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(15)
      .lean(),
  );
});
remediationsRouter.post(
  "/incidents/:incidentId/remediations",
  requireRole("engineer"),
  async (req, res) => {
    const { orgId } = req.tenant;
    const incidentId = parse(id, req.params.incidentId);
    const input = parse(remediationInput, req.body);
    const previous = await Remediations.findOne({ orgId, requestId: input.requestId }).lean();
    if (previous) {
      if (previous.incidentId !== incidentId || previous.investigationId !== input.investigationId)
        throw new HttpError(409, "This request key is already bound to a different proposal.");
      return res.json(previous);
    }
    const incident = await eligible(orgId, incidentId);
    const investigation = await findOr404(
      Investigations.findOne({
        orgId,
        _id: input.investigationId,
        incidentId,
        state: "completed",
      }).lean(),
    );
    const evidence =
      investigation.evidence
        ?.filter((item) => ["log", "trace", "metric"].includes(item.type))
        .slice(0, 3) ?? [];
    if (!evidence.length)
      throw new HttpError(422, "The investigation must contain operational evidence.");
    const now = new Date();
    const proposedBy = req.identity.userId;
    const plan = {
      ...input,
      _id: randomUUID(),
      orgId,
      incidentId,
      serviceId: incident.serviceId,
      serviceName: incident.serviceName,
      appId: incident.appId,
      environment: incident.environment,
      parameters: { healthyRequests: requestCount },
      expiresAt: new Date(now.getTime() + proposalTtlMs),
    };
    try {
      const created = await Remediations.create({
        ...plan,
        evidence,
        proposedBy,
        state: "proposed",
        active: true,
        occupied: true,
        binding: remediationBinding(plan),
        expectedEffect: "Append healthy request observations for the simulated service.",
        risk: "Recorded faults remain visible while the detector evaluates its rolling window.",
        history: [{ state: "proposed", at: now, actorId: proposedBy }],
      });
      await audit(orgId, "Remediation proposed", plan.action, proposedBy, incidentId);
      await broadcast(orgId, "incidents");
      return res.status(201).json(created);
    } catch (error) {
      if (!duplicate(error)) throw error;
      const same = await Remediations.findOne({
        orgId,
        requestId: input.requestId,
        incidentId,
        investigationId: input.investigationId,
      }).lean();
      if (same) return res.json(same);
      throw new HttpError(
        409,
        "An active or successful recovery already exists for this incident.",
      );
    }
  },
);

remediationsRouter.patch(
  "/remediations/:remediationId",
  requireRole("engineer"),
  async (req, res) => {
    const { orgId, role } = req.tenant;
    const actor = req.identity.userId;
    const command = parse(remediationDecision, req.body);
    const _id = parse(id, req.params.remediationId);
    if (
      (command.action === "approve" || command.action === "reject") &&
      role !== "admin" &&
      role !== "owner"
    )
      throw new HttpError(403, "An administrator must review this proposal.");
    const plan = await findOr404(Remediations.findOne({ orgId, _id }).lean());
    const now = new Date();
    if (!canDecide(plan.state, command.action, plan.expiresAt, now))
      throw new HttpError(409, "The proposal is expired or has already advanced.");
    if (command.action === "validate" || command.action === "approve")
      await eligible(orgId, plan.incidentId);
    if (
      command.action === "approve" &&
      (command.binding !== plan.binding || remediationBinding(plan) !== plan.binding)
    )
      throw new HttpError(409, "Approval does not match the stored action and parameters.");
    const targets = {
      validate: "awaiting_approval",
      approve: "approved",
      reject: "rejected",
      cancel: "cancelled",
    } as const;
    const advanced = await recordState(
      plan,
      targets[command.action],
      now,
      actor,
      undefined,
      command.action === "approve" ? { approvedBy: actor } : undefined,
      command.action === "validate"
        ? [
            {
              state: "validated",
              at: now,
              actorId: actor,
              detail: "Simulated target and fixed action verified.",
            },
          ]
        : [],
    );
    if (!advanced) throw new HttpError(409, "The proposal was updated by another operator.");
    if (command.action === "approve") await enqueueExecution(orgId, _id);
    res.json(advanced);
  },
);

export async function executeRemediation(orgId: string, _id: string) {
  let plan = await Remediations.findOne({
    orgId,
    _id,
    state: { $in: ["approved", "executing"] },
  }).lean();
  if (!plan) return;
  if (plan.state === "approved") {
    const now = new Date();
    if (plan.expiresAt <= now) {
      await recordState(
        plan,
        "cancelled",
        now,
        undefined,
        "Approval expired before the worker started.",
      );
      return;
    }
    await eligible(orgId, plan.incidentId);
    if (
      !plan.approvedBy ||
      !(await Members.exists({ orgId, userId: plan.approvedBy, role: { $in: ["admin", "owner"] } }))
    )
      throw new HttpError(403, "The approving member is no longer authorized.");
    if (
      remediationBinding(plan) !== plan.binding ||
      plan.parameters.healthyRequests !== requestCount
    )
      throw new HttpError(409, "Stored recovery action no longer matches its approval.");
    plan = await recordState(plan, "executing", now, undefined, undefined, { startedAt: now });
    if (!plan) return;
  }
  if (!plan.telemetryJobId) {
    const target = await eligible(orgId, plan.incidentId);
    if (
      target.serviceId !== plan.serviceId ||
      target.appId !== plan.appId ||
      target.environment !== plan.environment
    )
      throw new HttpError(409, "The incident target no longer matches the approved action.");
    const telemetryJobId = await enqueueTelemetry(orgId, plan.appId, buildRecovery(plan));
    await Remediations.updateOne({ orgId, _id, state: "executing" }, { $set: { telemetryJobId } });
  }
  await enqueueVerification(orgId, _id);
}

export async function verifyRemediation(orgId: string, _id: string) {
  const plan = await Remediations.findOne({ orgId, _id, state: "executing" }).lean();
  if (!plan) return;
  const ids = buildRecovery(plan)
    .filter((item) => item.kind === "request")
    .map((item) => item.eventId);
  const [healthyRequests, service, incident] = await Promise.all([
    Telemetry.countDocuments({
      orgId,
      appId: plan.appId,
      serviceId: plan.serviceId,
      environment: plan.environment,
      eventId: { $in: ids },
      kind: "request",
      statusCode: { $gte: 100, $lt: 500 },
    }),
    Services.findOne({ orgId, _id: plan.serviceId, appId: plan.appId }).select("health").lean(),
    Incidents.findOne({ orgId, _id: plan.incidentId, serviceId: plan.serviceId })
      .select("recoveredAt")
      .lean(),
  ]);
  if (healthyRequests !== requestCount || !service || !incident)
    throw new Error("The expected simulated recovery observations are unavailable.");
  await recordState(
    plan,
    "succeeded",
    new Date(),
    undefined,
    "All 32 simulated healthy requests were stored.",
    {
      verification: {
        healthyRequests,
        serviceHealth: service.health,
        signalRecovered: !!incident.recoveredAt && incident.recoveredAt >= plan.startedAt!,
      },
    },
  );
}

export async function failRemediation(orgId: string, _id: string) {
  const plan = await Remediations.findOne({
    orgId,
    _id,
    state: { $in: ["approved", "executing"] },
  }).lean();
  if (plan)
    await recordState(plan, "failed", new Date(), undefined, "Worker attempts were exhausted.");
}

export async function reconcileRemediations(orgId: string) {
  const pending = await Remediations.find({ orgId, active: true })
    .sort({ createdAt: 1 })
    .limit(24)
    .lean();
  for (const plan of pending) {
    if (beforeExecution.includes(plan.state) && plan.expiresAt <= new Date())
      await recordState(plan, "cancelled", new Date(), undefined, "Proposal expired.");
    else if (plan.state === "approved" || (plan.state === "executing" && !plan.telemetryJobId))
      await enqueueExecution(orgId, plan._id);
    else if (plan.state === "executing") await enqueueVerification(orgId, plan._id);
  }
}
