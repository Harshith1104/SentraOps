import { randomBytes, randomUUID } from "node:crypto";
import type { Scenario, TelemetryEvent } from "../../packages/shared/contracts.js";

export const sampleServices = [
  {
    name: "api-gateway",
    type: "api",
    version: "2.8.1",
    description: "Public entry point and request routing.",
  },
  {
    name: "auth-service",
    type: "api",
    version: "1.9.0",
    description: "Customer sessions and identity.",
  },
  {
    name: "checkout-api",
    type: "api",
    version: "3.4.2",
    description: "Checkout and order orchestration.",
  },
  {
    name: "inventory-db",
    type: "database",
    version: "1.6.1",
    description: "Product inventory and stock reservations.",
  },
  {
    name: "orders-worker",
    type: "worker",
    version: "2.2.0",
    description: "Asynchronous order fulfillment.",
  },
  {
    name: "payments-service",
    type: "api",
    version: "4.12.0",
    description: "Payments authorization and capture.",
  },
  {
    name: "product-catalog",
    type: "api",
    version: "2.5.3",
    description: "Product discovery and catalog read API.",
  },
];
export const demoPlaybooks = [
  {
    title: "Payments upstream timeout",
    tags: ["payments", "timeouts"],
    text: "# Payments upstream timeout\n\nWhen checkout returns HTTP 502 or 504, compare gateway and payments traces. Check the upstream provider's status, DNS and recent timeouts. Verify the failure is reproducible in one environment before changing routing. Run an approved canary and confirm idempotency before retrying charges.",
  },
  {
    title: "Database connection pool exhaustion",
    tags: ["database", "inventory"],
    text: "# Database pool exhaustion\n\nOn pool timeout exceptions, compare active connections and pool wait time against limits. Check slow queries and recent schema or connection setting changes. Inspect contention before raising pool size. Verify health and request latency after mitigation.",
  },
  {
    title: "Latency regression and recovery",
    tags: ["latency", "checkout"],
    text: "# Latency regression\n\nCompare p95 latency from the time of detection with a healthy baseline. Use traces to isolate slow dependency spans. Correlate deploy timestamps and check the same code path before escalating a rollback. Watch the recovery window and document the observed result.",
  },
  {
    title: "Missing heartbeat and unavailable service",
    tags: ["outage", "heartbeat"],
    text: "# Missing heartbeat\n\nCheck process status and health probes. Inspect whether telemetry is blocked separately from the service path. Check availability from a second observation point. Follow the approved recovery playbook and confirm two healthy windows.",
  },
];
const logText: Partial<Record<Scenario, string>> = {
  latency: "Request exceeded latency budget while waiting on checkout dependency",
  payment_failure: "Upstream payments authorization timed out in gateway",
  database_timeout: "Database connection pool timeout while reserving inventory",
  exceptions: "Unhandled application exception while processing order: invalid workflow state",
  downtime: "Service unavailable: upstream returned HTTP 503",
  traffic_spike: "Request volume exceeded the normal demo window",
};

export function makeSamples(
  serviceId: string,
  serviceName: string,
  at: number,
  count: number,
  scenario: Scenario = "recovery",
  beat = true,
): TelemetryEvent[] {
  const events: TelemetryEvent[] = [];
  const common = () => ({
    serviceId,
    eventId: randomUUID(),
    timestamp: new Date(at).toISOString(),
  });
  const fault = scenario !== "recovery";
  for (let index = 0; index < count; index++) {
    const traceId = randomBytes(16).toString("hex");
    const noise = Math.sin(at / 7e6 + index * 0.53) * 20 + Math.random() * 40;
    const base = 100 + serviceName.length * 3 + noise;
    const durationMs = Math.round(
      scenario === "latency"
        ? base + 720 + (index % 8) * 90
        : scenario === "database_timeout"
          ? base + 450
          : base,
    );
    const failing =
      scenario === "downtime" ||
      (scenario === "payment_failure" && index % 3 !== 0) ||
      (scenario === "database_timeout" && index % 2 === 0) ||
      (scenario === "exceptions" && index % 2 === 0);
    const statusCode = failing ? (scenario === "payment_failure" ? 504 : 503) : 200;
    events.push({
      ...common(),
      kind: "request",
      durationMs,
      statusCode,
      traceId,
      attributes: { route: "/demo/" + serviceName },
    });
    if ((fault && index % 4 === 0) || (!fault && index === 0 && count >= 14)) {
      events.push({
        ...common(),
        kind: "log",
        level: failing ? "ERROR" : fault ? "WARN" : "INFO",
        message: logText[scenario] ?? "Request completed successfully",
        traceId,
        attributes: { durationMs, statusCode, source: "isolated sample application" },
      });
      events.push({
        ...common(),
        kind: "trace",
        traceId,
        durationMs,
        statusCode,
        message: "HTTP request span for " + serviceName,
        span: {
          spanId: randomBytes(8).toString("hex"),
          name: "GET /demo/" + serviceName,
          kind: "server",
          status: failing ? "error" : "ok",
          endTimestamp: new Date(at + durationMs).toISOString(),
        },
        attributes: { simulated: true },
      });
    }
  }
  if (beat && scenario !== "downtime") events.push({ ...common(), kind: "heartbeat" });
  events.push({
    ...common(),
    kind: "resource",
    cpu: Math.round(22 + (count % 26) + Math.random() * 8),
    memoryMb: 110 + serviceName.length * 9,
  });
  return events;
}
export const defaultTargets: Record<Scenario, string> = {
  latency: "checkout-api",
  payment_failure: "payments-service",
  database_timeout: "inventory-db",
  exceptions: "orders-worker",
  downtime: "api-gateway",
  traffic_spike: "product-catalog",
  recovery: "payments-service",
};
