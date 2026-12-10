import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { TelemetryEvent } from "../../../packages/shared/contracts.js";
import { spanIdentifier, traceIdentifier } from "../../../packages/shared/traces.js";
import { Services } from "./db.js";
import { hash, HttpError, logger, parse } from "./runtime.js";
import { enqueueTelemetry, scopedIngestionKey } from "./telemetry.js";

const maximumSpans = 250;
const nano = z.union([
  z.string().regex(/^\d{1,20}$/),
  z.number().nonnegative().max(1e20).refine(Number.isInteger),
]);
const spanSchema = z.object({
  traceId: z.string().toLowerCase().pipe(traceIdentifier),
  spanId: z.string().toLowerCase().pipe(spanIdentifier),
  parentSpanId: z.union([z.literal(""), z.string().toLowerCase().pipe(spanIdentifier)]).optional(),
  name: z.string().trim().min(1).max(140),
  kind: z.number().int().min(0).max(5).default(0),
  status: z.object({ code: z.number().int().min(0).max(2).default(0) }).optional(),
  startTimeUnixNano: nano,
  endTimeUnixNano: nano,
});
const requestSchema = z.object({
  resourceSpans: z
    .array(
      z.object({
        resource: z
          .object({
            attributes: z
              .array(
                z.object({
                  key: z.string().max(256),
                  value: z.object({ stringValue: z.string().max(500).optional() }),
                }),
              )
              .max(128)
              .default([]),
          })
          .optional(),
        scopeSpans: z
          .array(
            z.object({
              spans: z.array(z.unknown()).max(maximumSpans).default([]),
            }),
          )
          .max(32)
          .default([]),
      }),
    )
    .max(32)
    .default([]),
});
const kinds = ["internal", "internal", "server", "client", "producer", "consumer"] as const;
const states = ["unset", "ok", "error"] as const;

function emitSpan(value: unknown, serviceId: string, now: number): TelemetryEvent | undefined {
  const parsed = spanSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const span = parsed.data;
  const start = BigInt(span.startTimeUnixNano);
  const end = BigInt(span.endTimeUnixNano);
  if (start > end || span.spanId === span.parentSpanId) return undefined;
  const from = Number(start / 1_000_000n);
  const to = Number(end / 1_000_000n);
  if (from < now - 7 * 86400000 || to > now + 300000 || to < from || to - from > 3600000)
    return undefined;
  const digest = hash(serviceId + span.traceId + span.spanId);
  const eventId = [
    digest.slice(0, 8),
    digest.slice(8, 12),
    "4" + digest.slice(13, 16),
    "8" + digest.slice(17, 20),
    digest.slice(20, 32),
  ].join("-");
  return {
    eventId,
    kind: "trace",
    serviceId,
    timestamp: new Date(from).toISOString(),
    traceId: span.traceId,
    durationMs: to - from,
    span: {
      name: span.name,
      spanId: span.spanId,
      parentSpanId: span.parentSpanId || undefined,
      kind: kinds[span.kind],
      status: states[span.status?.code ?? 0],
      endTimestamp: new Date(to).toISOString(),
    },
  };
}

export const otlpTraces = Router();
otlpTraces.post("/v1/traces", rateLimit({ windowMs: 60000, limit: 240 }), async (req, res) => {
  try {
    if (!req.is("application/json"))
      throw new HttpError(415, "Use OTLP/HTTP JSON for trace export.");
    const { orgId, appId } = await scopedIngestionKey(req.get("authorization"));
    const body = parse(requestSchema, req.body);
    const groups = body.resourceSpans.map(({ resource, scopeSpans }) => {
      const attributes = new Map(
        resource?.attributes.map(({ key, value }) => [key, value.stringValue]),
      );
      return {
        name: attributes.get("service.name"),
        environment: attributes.get("deployment.environment.name"),
        spans: scopeSpans.flatMap((scope) => scope.spans),
      };
    });
    const total = groups.reduce((sum, group) => sum + group.spans.length, 0);
    if (total > maximumSpans) throw new HttpError(413, "Export at most 250 spans per request.");
    if (!total) return res.json({});
    const names = [...new Set(groups.flatMap(({ name }) => (name ? [name] : [])))];
    const registered = await Services.find({ orgId, appId, name: { $in: names } })
      .select("name environment")
      .limit(160)
      .lean();
    const now = Date.now();
    const events = groups.flatMap((group) => {
      const matching = registered.filter(
        ({ name, environment }) =>
          name === group.name && (!group.environment || group.environment === environment),
      );
      if (matching.length !== 1) return [];
      return group.spans.flatMap((value) => {
        const event = emitSpan(value, matching[0]._id, now);
        return event ? [event] : [];
      });
    });
    if (events.length) await enqueueTelemetry(orgId, appId, events);
    return res.json(
      events.length === total
        ? {}
        : {
            partialSuccess: {
              rejectedSpans: String(total - events.length),
              errorMessage: "Unknown or ambiguous service resource, or invalid span fields.",
            },
          },
    );
  } catch (error) {
    if (error instanceof HttpError)
      return res.status(error.status).json({ message: error.message });
    logger.warn({ err: error }, "OTLP trace intake unavailable");
    return res.status(503).json({ message: "Trace intake unavailable." });
  }
});
