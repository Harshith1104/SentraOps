import { describe, expect, test, vi } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import { makeSamples } from "../../demo/sample-application/scenarios.js";
import {
  can,
  telemetry,
  transitions,
  type Evidence,
  type InvestigationReport,
} from "../../packages/shared/contracts.js";

vi.mock("../../apps/api/src/runtime.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../apps/api/src/runtime.js")>()),
}));
const runtime = await import("../../apps/api/src/runtime.js");
await runtime.closeRuntime();
const { evaluateRule, defaultRules } = await import("../../apps/api/src/detection.js");
const { summarize } = await import("../../apps/api/src/telemetry.js");
const { chunkText, retrievalTerms } = await import("../../apps/api/src/knowledge.js");
const { verifyReport } = await import("../../apps/api/src/agent.js");
const { verifySignature } = await import("../../apps/api/src/deployments.js");

test.each([
  ["payment_failure", "error_rate"],
  ["latency", "latency"],
  ["database_timeout", "database"],
  ["exceptions", "exceptions"],
  ["downtime", "unavailable"],
  ["traffic_spike", "volume"],
] as const)("emits validated demo observations for %s and breaches %s", (scenario, kind) => {
  const size = scenario === "traffic_spike" ? 165 : 36;
  const events = makeSamples(randomUUID(), "demo-service", Date.now(), size, scenario);
  expect(events.every((event) => telemetry.safeParse(event).success)).toBe(true);
  expect(
    evaluateRule(
      defaultRules.find((entry) => entry.kind === kind)!,
      events,
      null,
    ).breached,
  ).toBe(true);
});

describe("observations and rules", () => {
  test("validates signal-specific fields", () => {
    const base = {
      eventId: randomUUID(),
      serviceId: randomUUID(),
      timestamp: new Date().toISOString(),
    };
    expect(
      telemetry.safeParse({ ...base, kind: "request", durationMs: 12, statusCode: 200 }).success,
    ).toBe(true);
    expect(telemetry.safeParse({ ...base, kind: "request", durationMs: 12 }).success).toBe(false);
    expect(telemetry.safeParse({ ...base, kind: "trace" }).success).toBe(false);
    expect(
      telemetry.safeParse({ ...base, kind: "heartbeat", organizationId: randomUUID() }).success,
    ).toBe(false);
  });
  test("returns unknown for missing request data and calculates nearest-rank latency", () => {
    expect(summarize([]).availability).toBeNull();
    const rows = [10, 20, 50, 180].map((durationMs) => ({
      kind: "request",
      durationMs,
      statusCode: durationMs === 180 ? 503 : 200,
    }));
    expect(summarize(rows)).toMatchObject({
      requests: 4,
      errorRate: 25,
      avgLatency: 65,
      p95: 180,
      p99: 180,
      availability: 75,
    });
  });
  test("requires a sufficient request sample before evaluating error rate", () => {
    const rule = defaultRules.find((entry) => entry.kind === "error_rate")!;
    const rows = Array.from({ length: 8 }, () => ({
      kind: "request",
      statusCode: 503,
      durationMs: 150,
    }));
    expect(evaluateRule(rule, rows.slice(1), null)).toMatchObject({
      enough: false,
      breached: false,
    });
    expect(evaluateRule(rule, rows, null)).toMatchObject({
      enough: true,
      breached: true,
      value: 100,
    });
  });
  test("limits privileges and incident transitions", () => {
    expect(can("viewer", "engineer")).toBe(false);
    expect(can("admin", "owner")).toBe(false);
    expect(can("owner", "viewer")).toBe(true);
    expect(transitions.resolved).toEqual([]);
    expect(transitions.acknowledged).toContain("investigating");
  });
});
test("normalizes chunks and retains an overlap", () => {
  const document = "backend latency payment timeout ".repeat(42);
  const chunks = chunkText(document, 95, 20);
  expect(chunks.length).toBeGreaterThan(8);
  expect(chunks.every((part) => part.length <= 95)).toBe(true);
  expect(chunks[1]).toContain(chunks[0].slice(-14));
  expect(retrievalTerms('Why is the "payment" payment timeout?')).toBe("payment timeout");
  expect(() => chunkText(document, 10, 10)).toThrow();
});
test("rejects citations outside the tool results", () => {
  const evidence: Evidence[] = [
    {
      id: "log:stored",
      type: "log",
      title: "Timeout",
      content: "Payment timeouts observed",
      href: "/logs?record=stored",
    },
  ];
  const report: InvestigationReport = {
    summary: "Observed failures.",
    affectedComponents: ["payments"],
    hypotheses: [
      {
        title: "Timeout",
        explanation: "Reported by gateway",
        supporting: ["log:stored"],
        contradictory: [],
      },
    ],
    missingInformation: [],
    recommendedActions: [],
    limitations: [],
    risks: [],
    runbooks: [],
    status: "investigated",
  };
  expect(verifyReport(report, evidence)).toBe(report);
  expect(() => verifyReport({ ...report, runbooks: ["log:stored"] }, evidence)).toThrow(
    "Invalid runbook citation",
  );
  expect(() => verifyReport(report, [])).toThrow("Invalid evidence citation");
});
test("validates authenticated webhook fixtures", () => {
  const body = Buffer.from(JSON.stringify({ repository: { full_name: "sentraops/demo" } }));
  const secret = "fixture signing key";
  const signature = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
  expect(verifySignature(secret, body, signature)).toBe(true);
  expect(verifySignature("different key", body, signature)).toBe(false);
  expect(verifySignature(secret, body, "sha256=short")).toBe(false);
});
test("redacts credentials in messages and leaves ordinary diagnostics searchable", () => {
  expect(runtime.redactText("payment timeout token=demo-secret Bearer privatefixture")).toBe(
    "payment timeout token=[REDACTED] Bearer [REDACTED]",
  );
  expect(
    runtime.redactText('{"password":"fixture with spaces","detail":"payment timed out"}'),
  ).toBe('{"password":"[REDACTED]","detail":"payment timed out"}');
  expect(runtime.redactText("Authorization: Basic Rml4dHVyZQ==, retry scheduled")).toBe(
    "Authorization: [REDACTED], retry scheduled",
  );
});
