import { createHash, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { env, isProduction, origins } from "../../../packages/config/env.js";
import { email } from "../../../packages/shared/contracts.js";
import { Users } from "./db.js";
import { authLimit, startSession } from "./auth.js";
import { duplicate, HttpError, secret } from "./runtime.js";

export const githubAuth = Router();
const enabled = Boolean(
  env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.GITHUB_CALLBACK_URL,
);
const cookieName = "sentraops_github_state";
const cookie = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax" as const,
  path: "/api/v1/auth/github",
};
const nonce = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const pending = z.object({ state: nonce, verifier: nonce });
const signedUrl = (path: string) => new URL(path, origins[0]).toString();
githubAuth.get("/availability", (_req, res) => {
  res.json({ enabled });
});
githubAuth.get("/start", authLimit, (_req, res) => {
  if (!enabled) throw new HttpError(404, "GitHub sign-in is disabled.");
  const state = secret();
  const verifier = secret();
  res.cookie(cookieName, Buffer.from(JSON.stringify({ state, verifier })).toString("base64url"), {
    ...cookie,
    maxAge: 600000,
  });
  const link = new URL("https://github.com/login/oauth/authorize");
  link.search = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID!,
    redirect_uri: env.GITHUB_CALLBACK_URL!,
    scope: "read:user user:email",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  res.redirect(302, link.toString());
});
githubAuth.get("/callback", authLimit, async (req, res) => {
  if (!enabled) throw new HttpError(404, "GitHub sign-in is disabled.");
  res.clearCookie(cookieName, cookie);
  const input = z.object({ state: nonce, code: z.string().min(8).max(200) }).safeParse(req.query);
  const blob = z.string().max(500).safeParse(req.cookies[cookieName]);
  if (!input.success || !blob.success)
    return res.redirect(303, signedUrl("/login?github=cancelled"));
  try {
    const { state, verifier } = pending.parse(
      JSON.parse(Buffer.from(blob.data, "base64url").toString()),
    );
    if (!timingSafeEqual(Buffer.from(input.data.state), Buffer.from(state)))
      return res.redirect(303, signedUrl("/login?github=cancelled"));
    const timeout = AbortSignal.timeout(13000);
    const exchange = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      redirect: "error",
      signal: timeout,
      headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.GITHUB_CLIENT_ID!,
        client_secret: env.GITHUB_CLIENT_SECRET!,
        code: input.data.code,
        redirect_uri: env.GITHUB_CALLBACK_URL!,
        code_verifier: verifier,
      }),
    });
    if (!exchange.ok) throw new Error("OAuth exchange failed");
    const { access_token } = z
      .object({ access_token: z.string().min(1).max(500) })
      .parse(await exchange.json());
    const headers = {
      authorization: "Bearer " + access_token,
      accept: "application/vnd.github+json",
      "user-agent": "SentraOps",
    };
    const [profile, emails] = await Promise.all([
      fetch("https://api.github.com/user", { headers, redirect: "error", signal: timeout }),
      fetch("https://api.github.com/user/emails", { headers, redirect: "error", signal: timeout }),
    ]);
    if (!profile.ok || !emails.ok) throw new Error("GitHub identity unavailable");
    const person = z
      .object({
        id: z.number().int().positive(),
        login: z.string().min(1),
        name: z.string().nullable().optional(),
      })
      .parse(await profile.json());
    const verified = z
      .array(z.object({ email, verified: z.boolean(), primary: z.boolean() }))
      .max(200)
      .parse(await emails.json())
      .filter((entry) => entry.verified)
      .sort((a, b) => Number(b.primary) - Number(a.primary))[0];
    if (!verified) return res.redirect(303, signedUrl("/login?github=unverified"));
    const githubId = String(person.id);
    let user = await Users.findOne({ githubId });
    if (!user) {
      if (await Users.exists({ email: verified.email }))
        return res.redirect(303, signedUrl("/login?github=existing"));
      try {
        user = await Users.create({
          githubId,
          email: verified.email,
          name: (person.name?.trim() || person.login).slice(0, 80),
          passwordHash: "github",
        });
      } catch (error) {
        if (!duplicate(error)) throw error;
        user = await Users.findOne({ githubId });
        if (!user) return res.redirect(303, signedUrl("/login?github=existing"));
      }
    }
    await startSession(res, user, signedUrl("/overview"));
  } catch {
    if (!res.headersSent) res.redirect(303, signedUrl("/login?github=unavailable"));
  }
});
