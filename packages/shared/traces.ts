import { z } from "zod";

export const traceIdentifier = z.string().regex(/^(?!0{32}$)[a-f0-9]{32}$/);
export const spanIdentifier = z.string().regex(/^(?!0{16}$)[a-f0-9]{16}$/);
export const spanStatus = z.enum(["ok", "error", "unset"]);
export const traceSpan = z
  .object({
    spanId: spanIdentifier,
    parentSpanId: spanIdentifier.optional(),
    name: z.string().trim().min(1).max(140),
    endTimestamp: z.iso.datetime({ offset: true }),
    status: spanStatus,
    kind: z.enum(["server", "client", "internal", "producer", "consumer"]),
  })
  .strict();
export type TraceSpan = z.infer<typeof traceSpan>;
export type TraceStatus = z.infer<typeof spanStatus>;
export interface TraceSpanView extends TraceSpan {
  _id: string;
  serviceId: string;
  serviceName: string;
  at: string;
  durationMs: number;
  exclusiveMs: number;
  depth: number;
  relationship: "root" | "child" | "missing_parent" | "cycle";
  timingMismatch: boolean;
  message?: string;
  attributes?: Record<string, string | number | boolean | null>;
}
export interface TraceRow {
  traceId: string;
  at: string;
  spanCount: number;
  serviceCount: number;
  status: TraceStatus;
}
export interface TraceList {
  items: TraceRow[];
  limited: boolean;
}
export interface TraceDetail {
  traceId: string;
  at: string;
  end: string;
  elapsedMs: number;
  spans: TraceSpanView[];
  complete: boolean;
  limited: boolean;
  legacyRecords: number;
  logs: Array<{ _id: string; message?: string; level?: string; at: string }>;
  incidents: Array<{ _id: string; title: string; serviceName: string; detectedAt: string }>;
}
