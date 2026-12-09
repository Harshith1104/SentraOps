import express from "express";
import { performance } from "node:perf_hooks";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { trace } from "@opentelemetry/api";
import { scenario } from "../../packages/shared/contracts.js";
import { spanIdentifier, traceIdentifier } from "../../packages/shared/traces.js";
import { SentraOps } from "../../packages/telemetry-sdk/index.js";
import { makeSamples, sampleServices } from "./scenarios.js";

const app = express();
const port = Number(process.env.SAMPLE_PORT ?? 4100);
const serviceId = process.env.SAMPLE_SERVICE_ID;
const connect = (id?: string) =>
  process.env.SAMPLE_API_KEY && id
    ? new SentraOps({
        key: process.env.SAMPLE_API_KEY,
        serviceId: id,
        url: process.env.SAMPLE_API_URL ?? "http://127.0.0.1:4000",
      })
    : undefined;
const integration = connect(serviceId);
const dependencyIntegration = connect(process.env.SAMPLE_DEPENDENCY_SERVICE_ID);
const randomId = (length: number) => randomBytes(length).toString("hex");

const inventory = createServer(async (req, res) => {
  if (req.method !== "GET" || req.url !== "/inventory") return res.writeHead(404).end();
  const header = typeof req.headers.traceparent === "string" ? req.headers.traceparent : "";
  const [, traceId, parentSpanId] =
    /^00-([a-f0-9]{32})-([a-f0-9]{16})-[a-f0-9]{2}$/.exec(header) ?? [];
  if (
    !traceIdentifier.safeParse(traceId).success ||
    !spanIdentifier.safeParse(parentSpanId).success
  )
    return res.writeHead(400).end();
  const started = new Date();
  const unavailable =
    process.env.SAMPLE_FAULT === "true" && req.headers["x-simulated-fault"] === "1";
  await new Promise((resolve) => setTimeout(resolve, unavailable ? 70 : 35));
  const statusCode = unavailable ? 503 : 200;
  const active = trace.getActiveSpan()?.spanContext();
  const message = unavailable
    ? "Simulated inventory dependency unavailable"
    : "Simulated inventory request served";
  dependencyIntegration?.recordSpan(
    traceId,
    {
      spanId: active?.traceId === traceId ? active.spanId : randomId(8),
      parentSpanId,
      name: "GET /inventory",
      endTimestamp: new Date().toISOString(),
      status: unavailable ? "error" : "ok",
      kind: "server",
    },
    started,
    { message },
  );
  dependencyIntegration?.record({
    kind: "log",
    level: unavailable ? "ERROR" : "INFO",
    traceId,
    message,
  });
  dependencyIntegration?.record({
    kind: "request",
    traceId,
    statusCode,
    durationMs: Date.now() - started.getTime(),
  });
  res.writeHead(statusCode, { "content-type": "application/json" }).end("{}");
});
await new Promise<void>((resolve) => inventory.listen(0, "127.0.0.1", resolve));
const dependencyPort = (inventory.address() as AddressInfo).port;
app.get("/health", (_req, res) => {
  res.json({ status: "ok", simulated: true });
});
app.get("/demo/:service", async (req, res) => {
  const service = sampleServices.find((entry) => entry.name === req.params.service);
  if (!service) return res.status(404).json({ error: "Sample service not found." });
  const selected =
    process.env.SAMPLE_FAULT === "true"
      ? scenario.safeParse(req.query.fault ?? "recovery")
      : scenario.safeParse("recovery");
  if (!selected.success) return res.status(400).json({ error: "Unknown demo scenario." });
  const event = makeSamples(serviceId ?? "", service.name, Date.now(), 1, selected.data)[0];
  await trace
    .getTracer("sentraops-sample")
    .startActiveSpan("demo." + service.name, async (span) => {
      const started = performance.now();
      const startedAt = new Date();
      const active = span.spanContext();
      const traceId = traceIdentifier.safeParse(active.traceId).success
        ? active.traceId
        : randomId(16);
      const rootSpanId = spanIdentifier.safeParse(active.spanId).success
        ? active.spanId
        : randomId(8);
      res.setHeader("x-trace-id", traceId);
      let statusCode = event.statusCode ?? 200;
      if (service.name === "checkout-api") {
        const dependency = await fetch("http://127.0.0.1:" + dependencyPort + "/inventory", {
          headers: {
            traceparent: "00-" + traceId + "-" + rootSpanId + "-01",
            "x-simulated-fault": selected.data === "database_timeout" ? "1" : "0",
          },
          signal: AbortSignal.timeout(1500),
        }).catch(() => undefined);
        if (!dependency?.ok) statusCode = 503;
        await dependency?.arrayBuffer();
      }
      await new Promise((resolve) => setTimeout(resolve, event.durationMs));
      integration?.recordSpan(
        traceId,
        {
          spanId: rootSpanId,
          name: "GET /demo/" + service.name,
          endTimestamp: new Date().toISOString(),
          status: statusCode >= 500 ? "error" : "ok",
          kind: "server",
        },
        startedAt,
        { message: "Simulated sample application request" },
      );
      res
        .status(statusCode)
        .json({ simulated: true, service: service.name, scenario: selected.data });
      if (integration) {
        integration.record({
          kind: "request",
          durationMs: performance.now() - started,
          statusCode,
          traceId,
        });
        integration.record({ kind: "heartbeat" });
      }
      await Promise.all([integration?.flush(), dependencyIntegration?.flush()]).catch(
        (error: Error) => console.warn(error.message),
      );
      span.end();
    });
});
const server = app.listen(port, process.env.SAMPLE_HOST ?? "127.0.0.1", () =>
  console.log("SentraOps sample listening on " + port),
);
function shutdown() {
  server.close();
  inventory.close();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
