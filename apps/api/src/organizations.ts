import { Router } from "express";
import { z } from "zod";
import { env } from "../../../packages/config/env.js";
import {
  auditQuery,
  can,
  email,
  id,
  name,
  roleSchema,
} from "../../../packages/shared/contracts.js";
import { signedIn, requireRole, tenant } from "./auth.js";
import { Audit, Invites, Members, Orgs, Users, Telemetry } from "./db.js";
import { audit, broadcast, findOr404, hash, HttpError, parse, secret } from "./runtime.js";

export const orgRouter = Router();
orgRouter.use(signedIn);
orgRouter.get("/", async (req, res) => {
  const memberships = await Members.find({ userId: req.identity.userId }).limit(100).lean();
  const orgs = await Orgs.find({
    _id: { $in: memberships.map((entry) => entry.orgId) },
    ...(env.PUBLIC_DEMO_ONLY === "true"
      ? { demo: true, publicDemoExpiresAt: { $gt: new Date() } }
      : {}),
  })
    .sort({ name: 1 })
    .lean();
  const roles = new Map(memberships.map((member) => [member.orgId, member.role]));
  res.json(
    orgs.map(({ _id, name, demo, retentionDays }) => ({
      _id,
      name,
      demo,
      retentionDays,
      role: roles.get(_id),
    })),
  );
});
export async function createOrg(
  userId: string,
  orgName: string,
  demo = false,
  publicDemoExpiresAt?: Date,
) {
  const org = await Orgs.create({ ownerId: userId, name: orgName, demo, publicDemoExpiresAt });
  try {
    await Members.create({ orgId: org._id, userId, role: "owner" });
  } catch (error) {
    await Orgs.deleteOne({ _id: org._id, ownerId: userId });
    throw error;
  }
  await audit(org._id, "Workspace created", orgName, userId);
  return {
    _id: org._id,
    name: org.name,
    role: "owner" as const,
    demo: org.demo,
    retentionDays: org.retentionDays,
  };
}
orgRouter.post("/", async (req, res) => {
  if (env.PUBLIC_DEMO_ONLY === "true") throw new HttpError(403, "Open an isolated demo workspace.");
  const { name: orgName } = parse(z.object({ name }).strict(), req.body);
  if ((await Members.countDocuments({ userId: req.identity.userId })) >= 100)
    throw new HttpError(409, "Workspace limit reached.");
  res.status(201).json(await createOrg(req.identity.userId, orgName));
});
orgRouter.post("/invitations/accept", async (req, res) => {
  const { token } = parse(z.object({ token: z.string().length(43) }).strict(), req.body);
  const user = await findOr404(Users.findById(req.identity.userId).lean());
  const invitation = await findOr404(
    Invites.findOne({
      email: user.email,
      hash: hash(token),
      expiresAt: { $gt: new Date() },
    }).lean(),
    "Invitation not found or expired.",
  );
  await Members.updateOne(
    { orgId: invitation.orgId, userId: user._id },
    { $setOnInsert: { role: invitation.role } },
    { upsert: true },
  );
  const consumed = await Invites.deleteOne({ _id: invitation._id, orgId: invitation.orgId });
  if (consumed.deletedCount)
    await audit(invitation.orgId, "Invitation accepted", user.name, user._id);
  res.json({ _id: invitation.orgId });
});
export const settingsRouter = Router({ mergeParams: true });
settingsRouter.use(signedIn, tenant);
settingsRouter.patch("/", requireRole("admin"), async (req, res) => {
  const data = parse(
    z
      .object({ name: name.optional(), retentionDays: z.number().int().min(1).max(90).optional() })
      .strict(),
    req.body,
  );
  const { orgId } = req.tenant;
  const org = await findOr404(Orgs.findByIdAndUpdate(orgId, { $set: data }, { new: true }).lean());
  if (data.retentionDays !== undefined) {
    await Telemetry.collection.updateMany({ orgId }, [
      {
        $set: {
          expiresAt: { $dateAdd: { startDate: "$at", unit: "day", amount: data.retentionDays } },
        },
      },
    ]);
  }
  await audit(orgId, "Workspace updated", org.name, req.identity.userId);
  await broadcast(orgId, "settings");
  res.json({
    _id: org._id,
    name: org.name,
    demo: org.demo,
    role: req.tenant.role,
    retentionDays: org.retentionDays,
  });
});
settingsRouter.get("/members", async (req, res) => {
  const members = await Members.find({ orgId: req.tenant.orgId }).limit(250).lean();
  const users = await Users.find({ _id: { $in: members.map((member) => member.userId) } })
    .select("name email")
    .lean();
  res.json(
    members.map((member) => ({
      ...member,
      user: users.find((user) => user._id === member.userId),
    })),
  );
});
settingsRouter.post("/invitations", requireRole("admin"), async (req, res) => {
  const data = parse(z.object({ email, role: roleSchema.exclude(["owner"]) }).strict(), req.body);
  if (data.role === "admin" && req.tenant.role !== "owner")
    throw new HttpError(403, "Only owners can invite administrators.");
  const token = secret();
  const invitation = await Invites.create({
    ...data,
    orgId: req.tenant.orgId,
    hash: hash(token),
    expiresAt: new Date(Date.now() + 48 * 3600000),
  });
  await audit(
    req.tenant.orgId,
    "Invitation created",
    data.email,
    req.identity.userId,
    invitation._id,
  );
  res.status(201).json({ token, expiresAt: invitation.expiresAt });
});
settingsRouter.patch("/members/:memberId", requireRole("admin"), async (req, res) => {
  const { orgId } = req.tenant;
  const member = await findOr404(
    Members.findOne({ _id: parse(id, req.params.memberId), orgId }).lean(),
  );
  const data = parse(z.object({ role: roleSchema.exclude(["owner"]) }).strict(), req.body);
  if (
    member.role === "owner" ||
    (!can(req.tenant.role, "owner") && (member.role === "admin" || data.role === "admin"))
  )
    throw new HttpError(403, "Only owners can manage administrators.");
  const updated = await findOr404(
    Members.findOneAndUpdate(
      { _id: member._id, orgId, role: member.role },
      { $set: data },
      { new: true },
    ).lean(),
  );
  await audit(
    orgId,
    "Role changed",
    member.role + " → " + data.role,
    req.identity.userId,
    member.userId,
  );
  await broadcast(orgId, "settings");
  res.json(updated);
});
settingsRouter.delete("/members/:memberId", requireRole("admin"), async (req, res) => {
  const { orgId } = req.tenant;
  const member = await findOr404(
    Members.findOne({ _id: parse(id, req.params.memberId), orgId }).lean(),
  );
  if (member.role === "owner" || (member.role === "admin" && req.tenant.role !== "owner"))
    throw new HttpError(403, "This membership is protected.");
  await Members.deleteOne({ _id: member._id, orgId, role: member.role });
  await audit(orgId, "Member removed", member.role, req.identity.userId, member.userId);
  await broadcast(orgId, "settings");
  res.sendStatus(204);
});
settingsRouter.get("/audit", requireRole("admin"), async (req, res) => {
  const { page, ...filters } = parse(auditQuery, req.query);
  res.json(
    await Audit.find({ orgId: req.tenant.orgId, ...filters })
      .sort({ createdAt: -1 })
      .skip((page - 1) * 50)
      .limit(50)
      .maxTimeMS(2500)
      .lean(),
  );
});
