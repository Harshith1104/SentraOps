import { afterEach, beforeEach, expect, test, vi } from "vitest";

const config = () => import("../../packages/config/env.js");

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("JWT_SECRET", "fixture-signing-value-do-not-deploy");
  vi.stubEnv("AI_SHARED_SECRET", "fixture-internal-value-do-not-deploy");
  vi.stubEnv("WEBHOOK_ENCRYPTION_SECRET", "fixture-encryption-value-do-not-deploy");
  vi.stubEnv("WEB_ORIGINS", "https://ops.example.test");
  vi.stubEnv("HOST", "127.0.0.1");
  vi.stubEnv("TRUST_PROXY", "false");
  vi.stubEnv("PUBLIC_DEMO_ONLY", "false");
});

test("hosted public demo accepts only credential-free investigations", async () => {
  vi.stubEnv("DEMO_ENABLED", "true");
  vi.stubEnv("PUBLIC_DEMO_ONLY", "true");
  vi.stubEnv("AI_PROVIDER", "ollama");
  await expect(config()).rejects.toThrow("A dedicated public demo requires");
  vi.resetModules();
  vi.stubEnv("AI_PROVIDER", "deterministic");
  vi.stubEnv("EMBEDDING_MODEL", "fixture-external-model");
  await expect(config()).rejects.toThrow(
    "requires demo mode, deterministic investigations and local indexing",
  );
  vi.resetModules();
  vi.stubEnv("EMBEDDING_MODEL", "");
  await expect(config()).resolves.toMatchObject({ env: { PUBLIC_DEMO_ONLY: "true" } });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

test("requires independent signing, worker authentication and encryption secrets", async () => {
  vi.stubEnv("WEBHOOK_ENCRYPTION_SECRET", process.env.JWT_SECRET);
  await expect(config()).rejects.toThrow("Set independent production secrets.");
});

test("rejects an insecure public origin in production", async () => {
  vi.stubEnv("WEB_ORIGINS", "https://ops.example.test,http://second.example.test");
  await expect(config()).rejects.toThrow("Set WEB_ORIGINS to exact HTTPS origins");
});

test("accepts independent production secrets and an explicit HTTPS origin", async () => {
  await expect(config()).resolves.toMatchObject({
    isProduction: true,
    secureSessionCookie: true,
    origins: ["https://ops.example.test"],
  });
});

test("allows the compiled loopback launcher and requires HTTPS for hosted proxy origins", async () => {
  vi.stubEnv("WEB_ORIGINS", "http://127.0.0.1:5173");
  await expect(config()).resolves.toMatchObject({
    origins: ["http://127.0.0.1:5173"],
    secureSessionCookie: false,
  });
  vi.resetModules();
  vi.stubEnv("TRUST_PROXY", "true");
  await expect(config()).rejects.toThrow("Set WEB_ORIGINS to exact HTTPS origins");
});
