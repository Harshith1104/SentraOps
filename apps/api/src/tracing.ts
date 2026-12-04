import { config } from "dotenv";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";

config({ quiet: true });
if (process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT) {
  const sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME ?? "sentraops-api",
    traceExporter: new OTLPTraceExporter(),
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (req) =>
          ["/health", "/ready", "/metrics"].includes(req.url ?? ""),
      }),
    ],
  });
  sdk.start();
  process.once("SIGTERM", () => void sdk.shutdown());
  process.once("SIGINT", () => void sdk.shutdown());
}
