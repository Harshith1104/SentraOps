import express, { type RequestHandler, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import {
  can,
  email,
  id,
  loginSchema,
  name,
  password,
  registerSchema,
  type Role,
  type UserProfile,
} from "../../../packages/shared/contracts.js";
import { env, origins, secureSessionCookie } from "../../../packages/config/env.js";
import { Members, Orgs, Resets, Sessions, Users } from "./db.js";
import { HttpError, findOr404, hash, parse, secret } from "./runtime.js";
import nodemailer from "nodemailer";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- Express exposes the request augmentation in this namespace.
  namespace Express {
    interface Request {
      identity: { userId: string; sessionId: string };
      tenant: { orgId: string; role: Role; demo: boolean; retentionDays: number };
    }
  }
}
const router = express.Router();
export default router;
export const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 45,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many authentication requests." },
});
const sessionLimit = rateLimit({
  windowMs: 60000,
  limit: 90,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many session requests." },
});
const cookieName = "sentraops_refresh";
const cookieConfig = {
  httpOnly: true,
  secure: secureSessionCookie,
  sameSite: "lax" as const,
  path: "/api/v1/auth",
};
const ttl = 14 * 24 * 3600 * 1000;
const publicDemoTtl = 60 * 60 * 1000;
const expires = () =>
  new Date(Date.now() + (env.PUBLIC_DEMO_ONLY === "true" ? publicDemoTtl : ttl));
const tokenSchema = z.object({ sub: id, sid: id, exp: z.number() });
const dummyHash = bcrypt.hashSync("sentraops-invalid-account-fallback", 12);
const mailer = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : undefined;
export const profile = (user: UserProfile): UserProfile => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  notifications: user.notifications,
});

function issue(
  res: Response,
  user: UserProfile,
  sessionId: string,
  refresh: string,
  expiresAt: Date,
) {
  const accessToken = jwt.sign({ sid: sessionId }, env.JWT_SECRET, {
    algorithm: "HS256",
    subject: user._id,
    issuer: "sentraops",
    audience: "sentraops-web",
    expiresIn: "15m",
  });
  res.cookie(cookieName, refresh, {
    ...cookieConfig,
    maxAge: Math.max(0, expiresAt.getTime() - Date.now()),
  });
  res.json({ user: profile(user), accessToken });
}
export async function startSession(
  res: Response,
  user: UserProfile,
  redirect?: string,
  expiresAt = expires(),
) {
  const refresh = secret();
  const session = await Sessions.create({
    userId: user._id,
    hash: hash(refresh),
    expiresAt,
  });
  if (redirect) {
    res.cookie(cookieName, refresh, { ...cookieConfig, maxAge: ttl });
    res.redirect(303, redirect);
    return;
  }
  issue(res, user, session._id, refresh, session.expiresAt);
}
export async function authenticate(value: unknown) {
  if (typeof value !== "string") throw new HttpError(401, "Sign in to continue.");
  let token;
  try {
    token = tokenSchema.parse(
      jwt.verify(value, env.JWT_SECRET, {
        algorithms: ["HS256"],
        issuer: "sentraops",
        audience: "sentraops-web",
      }),
    );
  } catch {
    throw new HttpError(401, "Session expired. Sign in to continue.");
  }
  if (
    !(await Sessions.exists({ _id: token.sid, userId: token.sub, expiresAt: { $gt: new Date() } }))
  )
    throw new HttpError(401, "Session expired. Sign in to continue.");
  return { userId: token.sub, sessionId: token.sid, expiresAt: token.exp * 1000 };
}
export const signedIn: RequestHandler = async (req, _res, next) => {
  req.identity = await authenticate(req.get("authorization")?.match(/^Bearer (.+)$/)?.[1]);
  next();
};
export const tenant: RequestHandler = async (req, _res, next) => {
  const orgId = parse(id, req.params.orgId);
  const member = await findOr404(Members.findOne({ orgId, userId: req.identity.userId }).lean());
  const org = await findOr404(Orgs.findById(orgId).lean());
  if (
    env.PUBLIC_DEMO_ONLY === "true" &&
    (!org.demo || !org.publicDemoExpiresAt || org.publicDemoExpiresAt <= new Date())
  )
    throw new HttpError(404, "Workspace unavailable.");
  req.tenant = { orgId, role: member.role, demo: org.demo, retentionDays: org.retentionDays };
  next();
};
export const requireRole =
  (role: Role): RequestHandler =>
  (req, _res, next) => {
    if (!can(req.tenant.role, role))
      throw new HttpError(403, "Your workspace role does not permit this action.");
    next();
  };
function sameOrigin(origin: string | undefined) {
  if (origin && !origins.includes(origin)) throw new HttpError(403, "Origin is not allowed.");
}
router.post("/register", authLimit, async (req, res) => {
  if (env.PUBLIC_DEMO_ONLY === "true") throw new HttpError(403, "Open an isolated demo workspace.");
  sameOrigin(req.get("origin"));
  const data = parse(registerSchema, req.body);
  const user = await Users.create({
    name: data.name,
    email: data.email,
    passwordHash: await bcrypt.hash(data.password, 12),
  });
  await startSession(res.status(201), user);
});
router.post("/login", authLimit, async (req, res) => {
  sameOrigin(req.get("origin"));
  const data = parse(loginSchema, req.body);
  const user = await Users.findOne({ email: data.email }).lean();
  const valid = await bcrypt.compare(
    data.password,
    user?.passwordHash?.startsWith("$2") ? user.passwordHash : dummyHash,
  );
  if (!user || !user.passwordHash.startsWith("$2") || !valid)
    throw new HttpError(401, "Email or password is incorrect.");
  await startSession(res, user);
});
router.post("/refresh", sessionLimit, async (req, res) => {
  sameOrigin(req.get("origin"));
  const current = z.string().length(43).safeParse(req.cookies[cookieName]);
  if (!current.success) throw new HttpError(401, "Sign in to continue.");
  const refresh = secret();
  const session = await Sessions.findOneAndUpdate(
    { hash: hash(current.data), expiresAt: { $gt: new Date() } },
    {
      $set: {
        hash: hash(refresh),
        ...(env.PUBLIC_DEMO_ONLY === "true" ? {} : { expiresAt: expires() }),
      },
    },
    { new: true },
  ).lean();
  if (!session) throw new HttpError(401, "Refresh token already used or expired.");
  const user = await findOr404(Users.findById(session.userId).lean());
  issue(res, user, session._id, refresh, session.expiresAt);
});
router.post("/logout", sessionLimit, async (req, res) => {
  sameOrigin(req.get("origin"));
  const current = z.string().length(43).safeParse(req.cookies[cookieName]);
  if (current.success) await Sessions.deleteOne({ hash: hash(current.data) });
  res.clearCookie(cookieName, cookieConfig).sendStatus(204);
});
router.get("/me", signedIn, async (req, res) => {
  res.json(profile(await findOr404(Users.findById(req.identity.userId).lean())));
});
router.patch("/me", signedIn, async (req, res) => {
  const input = parse(
    z.object({ name: name.optional(), notifications: z.boolean().optional() }).strict(),
    req.body,
  );
  const user = await findOr404(
    Users.findByIdAndUpdate(req.identity.userId, { $set: input }, { new: true }).lean(),
  );
  res.json(profile(user));
});
router.post("/password/request", authLimit, async (req, res) => {
  sameOrigin(req.get("origin"));
  const input = parse(z.object({ email }).strict(), req.body);
  if (!mailer) throw new HttpError(503, "Password reset delivery is unavailable.");
  const user = await Users.findOne({ email: input.email }).lean();
  if (user?.passwordHash.startsWith("$2")) {
    const token = secret();
    await Resets.create({
      userId: user._id,
      hash: hash(token),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });
    const link = new URL("/reset-password", origins[0]);
    link.hash = new URLSearchParams({ token }).toString();
    await mailer.sendMail({
      from: env.MAIL_FROM,
      to: user.email,
      subject: "Reset your SentraOps password",
      text: "Open this link within 30 minutes: " + link,
    });
  }
  res.sendStatus(202);
});
router.post("/password/reset", authLimit, async (req, res) => {
  sameOrigin(req.get("origin"));
  const input = parse(z.object({ token: z.string().length(43), password }).strict(), req.body);
  const passwordHash = await bcrypt.hash(input.password, 12);
  const reset = await Resets.findOneAndDelete({
    hash: hash(input.token),
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!reset) throw new HttpError(400, "Reset link is invalid or expired.");
  await Users.updateOne({ _id: reset.userId }, { $set: { passwordHash } });
  await Promise.all([
    Sessions.deleteMany({ userId: reset.userId }),
    Resets.deleteMany({ userId: reset.userId }),
  ]);
  res.clearCookie(cookieName, cookieConfig).sendStatus(204);
});
