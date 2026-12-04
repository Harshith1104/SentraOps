import express from "express";
import { performance } from "node:perf_hooks";
import { trace } from "@opentelemetry/api";
import { scenario } from "../../packages/shared/contracts.js";
import { SentraOps } from "../../packages/telemetry-sdk/index.js";
import { makeSamples, sampleServices } from "./scenarios.js";

const app = express();
const port = Number(process.env.SAMPLE_PORT ?? 4100);
const serviceId = process.env.SAMPLE_SERVICE_ID;
const integration =
  process.env.SAMPLE_API_KEY && serviceId
    ? new SentraOps({
        key: process.env.SAMPLE_API_KEY,
        serviceId,
        url: process.env.SAMPLE_API_URL ?? "http://127.0.0.1:4000",
      })
    : undefined;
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
      const traceId = span.spanContext().traceId;
      if (/[1-9a-f]/i.test(traceId)) res.setHeader("x-trace-id", traceId);
      await new Promise((resolve) => setTimeout(resolve, event.durationMs));
      res
        .status(event.statusCode ?? 200)
        .json({ simulated: true, service: service.name, scenario: selected.data });
      if (integration) {
        integration.record({
          kind: "request",
          durationMs: performance.now() - started,
          statusCode: event.statusCode,
        });
        integration.record({ kind: "heartbeat" });
        await integration.flush().catch((error: Error) => console.warn(error.message));
      }
      span.end();
    });
});
const server = app.listen(port, process.env.SAMPLE_HOST ?? "127.0.0.1", () =>
  console.log("SentraOps sample listening on " + port),
);
process.once("SIGTERM", () => server.close());
