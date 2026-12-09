import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { Router, raw } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { environment, id } from "../../../packages/shared/contracts.js";
import { deploymentInput } from "../../../packages/shared/change.js";
import { env } from "../../../packages/config/env.js";
import { Apps, Deployments, Services } from "./db.js";
import { requireRole } from "./auth.js";
import {
  audit,
  broadcast,
  duplicate,
  findOr404,
  hash,
  HttpError,
  parse,
  redactText,
  secret,
} from "./runtime.js";
const oneLine = z.string().trim().min(1).max(120);
const commit = z.string().regex(/^[a-f0-9]{7,64}$/i);
const integrationKey = Buffer.from(
  hash("sentraops-webhook-v1:" + (env.WEBHOOK_ENCRYPTION_SECRET ?? env.JWT_SECRET)),
  "hex",
);
function seal(value: string, appId: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", integrationKey, iv);
  cipher.setAAD(Buffer.from(appId));
  const encrypted = Buffer.concat([cipher.update(value), cipher.final()]);
  return "v1." + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}
function unseal(value: string, appId: string) {
  if (!value.startsWith("v1.")) return value;
  const data = Buffer.from(value.slice(3), "base64url");
  const decipher = createDecipheriv("aes-256-gcm", integrationKey, data.subarray(0, 12));
  decipher.setAAD(Buffer.from(appId));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString();
}
export const deployRouter = Router();
deployRouter.get("/deployments", async (req, res) => {
  const input = parse(
    z
      .object({ appId: id.optional(), environment: environment.optional(), record: id.optional() })
      .strict(),
    req.query,
  );
  const { record, ...scope } = input;
  res.json(
    await Deployments.find({
      orgId: req.tenant.orgId,
      ...scope,
      ...(record ? { _id: record } : {}),
    })
      .sort({ at: -1 })
      .limit(100)
      .lean(),
  );
});
deployRouter.post("/deployments", requireRole("engineer"), async (req, res) => {
  const input = parse(deploymentInput, req.body);
  const { orgId } = req.tenant;
  const application = await findOr404(
    Apps.findOne({ _id: input.appId, orgId }).select("repository").lean(),
  );
  if (input.serviceId)
    await findOr404(
      Services.findOne({
        _id: input.serviceId,
        orgId,
        appId: input.appId,
        environment: input.environment,
      }).lean(),
    );
  const deployment = await Deployments.create({
    ...input,
    repository: application.repository,
    message: redactText(input.message),
    files: input.files.map(redactText),
    orgId,
    at: new Date(),
    source: "manual",
  });
  if (input.serviceId)
    await Services.updateOne(
      { _id: input.serviceId, orgId, appId: input.appId },
      { $set: { version: input.version } },
    );
  await audit(orgId, "Deployment recorded", input.version, req.identity.userId, deployment._id);
  await broadcast(orgId, "telemetry");
  res.status(201).json(deployment);
});
deployRouter.put("/applications/:appId/github", requireRole("admin"), async (req, res) => {
  const { orgId } = req.tenant;
  const appId = parse(id, req.params.appId);
  const { repository } = parse(
    z
      .object({
        repository: z
          .string()
          .max(150)
          .regex(/^[\w.-]+\/[\w.-]+$/),
      })
      .strict(),
    req.body,
  );
  const githubSecret = secret();
  await findOr404(
    Apps.findOneAndUpdate(
      { orgId, _id: appId },
      { $set: { repository, githubSecret: seal(githubSecret, appId) } },
    ).lean(),
  );
  await audit(orgId, "GitHub webhook configured", repository, req.identity.userId, appId);
  res.json({ repository, secret: githubSecret, path: "/api/v1/webhooks/github/" + appId });
});
export function verifySignature(signingSecret: string, body: Buffer, signature?: string) {
  if (!signature || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const actual = createHmac("sha256", signingSecret).update(body).digest();
  return timingSafeEqual(actual, Buffer.from(signature.slice(7), "hex"));
}
export const webhooks = Router();
const repo = z.object({ full_name: z.string().max(150) });
const fileList = z.array(z.string().max(240)).max(400).optional();
const push = z.object({
  repository: repo,
  head_commit: z
    .object({
      id: commit,
      message: z.string().max(10000),
      timestamp: z.iso.datetime({ offset: true }),
      added: fileList,
      modified: fileList,
      removed: fileList,
    })
    .nullable(),
});
const deploy = z.object({
  repository: repo,
  deployment: z.object({
    id: z.number().int().positive(),
    sha: commit,
    ref: oneLine,
    created_at: z.iso.datetime({ offset: true }),
  }),
  deployment_status: z.object({
    state: z.string(),
    environment: environment.optional(),
    created_at: z.iso.datetime({ offset: true }).optional(),
  }),
});
webhooks.post(
  "/github/:appId",
  rateLimit({ windowMs: 60000, limit: 120 }),
  raw({ type: "application/json", limit: "1mb" }),
  async (req, res) => {
    const appId = parse(id, req.params.appId);
    const app = await findOr404(Apps.findById(appId).select("+githubSecret").lean());
    let signingSecret = "";
    if (app.githubSecret) {
      try {
        signingSecret = unseal(app.githubSecret, appId);
      } catch {
        /* A rotated configuration requires a new webhook secret. */
      }
    }
    if (
      !Buffer.isBuffer(req.body) ||
      !signingSecret ||
      !verifySignature(signingSecret, req.body, req.get("x-hub-signature-256"))
    )
      throw new HttpError(401, "GitHub signature is invalid.");
    let body: unknown;
    try {
      body = JSON.parse(req.body.toString("utf8"));
    } catch {
      throw new HttpError(400, "Invalid webhook payload.");
    }
    const delivery = parse(id, req.get("x-github-delivery"));
    const type = req.get("x-github-event");
    let data;
    if (type === "push") {
      const item = parse(push, body);
      const head = item.head_commit;
      if (!head) return res.sendStatus(204);
      data = {
        repository: item.repository.full_name,
        version: head.id.slice(0, 8),
        commit: head.id,
        message: redactText(head.message.slice(0, 600)),
        environment: "development",
        files: [
          ...new Set([...(head.added ?? []), ...(head.modified ?? []), ...(head.removed ?? [])]),
        ]
          .slice(0, 100)
          .map(redactText),
        at: new Date(head.timestamp),
        source: "github-push",
      };
    } else if (type === "deployment_status") {
      const item = parse(deploy, body);
      if (item.deployment_status.state !== "success") return res.sendStatus(204);
      const target = item.deployment_status.environment ?? "production";
      data = {
        repository: item.repository.full_name,
        version: item.deployment.ref,
        environment: target,
        commit: item.deployment.sha,
        message: "GitHub deployment completed",
        files: [],
        at: new Date(item.deployment_status.created_at ?? item.deployment.created_at),
        source: "github-deployment",
        eventKey: hash("github-deployment:" + item.deployment.id + ":" + target),
      };
    } else return res.sendStatus(204);
    if (data.repository.toLowerCase() !== app.repository?.toLowerCase())
      throw new HttpError(422, "Repository is not connected to this application.");
    const age = Date.now() - data.at.getTime();
    if (age > 7 * 86400000 || age < -300000)
      throw new HttpError(422, "GitHub event is outside the replay window.");
    const { repository, ...entry } = data;
    try {
      await Deployments.create({
        ...entry,
        repository,
        orgId: app.orgId,
        appId,
        delivery,
        fingerprint: hash(req.body.toString("base64")),
      });
    } catch (error) {
      if (duplicate(error)) return res.sendStatus(204);
      throw error;
    }
    await audit(app.orgId, "GitHub event recorded", repository, undefined, appId);
    await broadcast(app.orgId, "telemetry");
    return res.sendStatus(204);
  },
);
