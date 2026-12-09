import { randomUUID } from "node:crypto";
import { trace } from "@opentelemetry/api";
import type { TelemetryEvent } from "../shared/contracts.js";
import type { TraceSpan } from "../shared/traces.js";

type Sample = Omit<TelemetryEvent, "eventId" | "serviceId" | "timestamp">;
export class SentraOps {
  private pending: TelemetryEvent[] = [];
  private inflight?: Promise<void>;
  constructor(private config: { url: string; key: string; serviceId: string; maxQueue?: number }) {}
  record(sample: Sample, timestamp = new Date()) {
    if (this.pending.length >= (this.config.maxQueue ?? 1000))
      throw new Error("SentraOps buffer is full.");
    const span = trace.getActiveSpan()?.spanContext();
    this.pending.push({
      ...sample,
      traceId:
        sample.traceId ?? (span && /[1-9a-f]/i.test(span.traceId) ? span.traceId : undefined),
      eventId: randomUUID(),
      serviceId: this.config.serviceId,
      timestamp: timestamp.toISOString(),
    });
  }
  recordSpan(
    traceId: string,
    span: TraceSpan,
    startedAt: Date,
    metadata: Pick<Sample, "message" | "attributes"> = {},
  ) {
    this.record(
      {
        ...metadata,
        kind: "trace",
        traceId,
        span,
        durationMs: Date.parse(span.endTimestamp) - startedAt.getTime(),
      },
      startedAt,
    );
  }
  async flush() {
    if (this.inflight) return this.inflight;
    this.inflight = this.send();
    try {
      await this.inflight;
    } finally {
      this.inflight = undefined;
    }
  }
  private async send() {
    while (this.pending.length) {
      const events = this.pending.slice(0, 150);
      for (let attempt = 0; ; attempt++) {
        try {
          const response = await fetch(new URL("/api/v1/ingest/telemetry", this.config.url), {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: "Bearer " + this.config.key,
            },
            body: JSON.stringify({ events }),
            signal: AbortSignal.timeout(8000),
          });
          if (response.ok) break;
          if (response.status < 500 && response.status !== 429) {
            this.pending.splice(0, events.length);
            throw new RejectedBatch(response.status);
          }
          throw new Error("Telemetry ingestion returned " + response.status);
        } catch (error) {
          if (attempt >= 3 || error instanceof RejectedBatch) throw error;
          await new Promise((resolve) =>
            setTimeout(resolve, 250 * 2 ** attempt + Math.random() * 150),
          );
        }
      }
      this.pending.splice(0, events.length);
    }
  }
}
class RejectedBatch extends Error {
  constructor(status: number) {
    super("Telemetry batch rejected with HTTP " + status);
  }
}
