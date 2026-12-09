import { Router } from "express";
import { z } from "zod";
import { environment, id } from "../../../packages/shared/contracts.js";
import {
  spanStatus,
  traceIdentifier,
  type TraceSpan,
  type TraceSpanView,
  type TraceStatus,
} from "../../../packages/shared/traces.js";
import { Incidents, Services, Telemetry, type Observation } from "./db.js";
import { HttpError, parse } from "./runtime.js";

type Span = TraceSpan &
  Pick<Observation, "_id" | "serviceId" | "message" | "attributes"> & { at: Date };
const detailLimit = 250;
const listLimit = 1200;
const fifteenMinutes = 15 * 60_000;

export function reconstructTrace(spans: Span[], serviceNames: ReadonlyMap<string, string>) {
  const ordered = [...spans].sort(
    (a, b) =>
      a.at.getTime() - b.at.getTime() ||
      a.spanId.localeCompare(b.spanId) ||
      a._id.localeCompare(b._id),
  );
  const byId = new Map<string, Span>();
  for (const span of ordered) if (!byId.has(span.spanId)) byId.set(span.spanId, span);
  const cyclic = new Set<string>();
  const visited = new Set<string>();
  for (const seed of byId.keys()) {
    const path = new Map<string, number>();
    let next: string | undefined = seed;
    while (next && byId.has(next) && !visited.has(next) && !path.has(next)) {
      path.set(next, path.size);
      next = byId.get(next)?.parentSpanId;
    }
    const cycleStart = next ? path.get(next) : undefined;
    for (const [key, index] of path) {
      visited.add(key);
      if (cycleStart !== undefined && index >= cycleStart) cyclic.add(key);
    }
  }
  const forest: Span[] = [];
  const children = new Map<string, Span[]>();
  const relationship = new Map<string, TraceSpanView["relationship"]>();
  for (const span of byId.values()) {
    const parent = span.parentSpanId ? byId.get(span.parentSpanId) : undefined;
    const edge = cyclic.has(span.spanId)
      ? "cycle"
      : parent
        ? "child"
        : span.parentSpanId
          ? "missing_parent"
          : "root";
    relationship.set(span.spanId, edge);
    if (edge === "child" && parent) {
      const siblings = children.get(parent.spanId);
      if (siblings) siblings.push(span);
      else children.set(parent.spanId, [span]);
    } else forest.push(span);
  }
  let complete = forest.length === 1 && spans.length === byId.size;
  const pending = forest.map((span) => ({ span, depth: 0 })).reverse();
  const items: TraceSpanView[] = [];
  while (pending.length) {
    const { span, depth } = pending.pop()!;
    const start = span.at.getTime();
    const end = Date.parse(span.endTimestamp);
    const parent = span.parentSpanId ? byId.get(span.parentSpanId) : undefined;
    const edge = relationship.get(span.spanId)!;
    const timingMismatch =
      edge === "child" &&
      !!parent &&
      (start < parent.at.getTime() || end > Date.parse(parent.endTimestamp));
    if (timingMismatch || edge === "cycle" || edge === "missing_parent") complete = false;
    const nested = children.get(span.spanId) ?? [];
    let covered = 0;
    let countedUntil = start;
    // The children retain global start-time order. Count the union of their clipped intervals.
    for (const child of nested) {
      const left = Math.max(start, child.at.getTime(), countedUntil);
      const right = Math.min(end, Date.parse(child.endTimestamp));
      if (right <= left) continue;
      covered += right - left;
      countedUntil = right;
    }
    items.push({
      ...span,
      at: span.at.toISOString(),
      serviceName: serviceNames.get(span.serviceId) ?? "Unavailable service",
      durationMs: end - start,
      exclusiveMs: end - start - covered,
      depth,
      relationship: edge,
      timingMismatch,
    });
    for (let index = nested.length - 1; index >= 0; index--)
      pending.push({ span: nested[index], depth: depth + 1 });
  }
  return { spans: items, complete };
}

export const tracesRouter = Router();
tracesRouter.get("/traces", async (req, res) => {
  const { hours, status, ...scope } = parse(
    z
      .object({
        hours: z.coerce.number().int().min(1).max(168).default(24),
        status: spanStatus.optional(),
        traceId: traceIdentifier.optional(),
        serviceId: id.optional(),
        environment: environment.optional(),
      })
      .strict(),
    req.query,
  );
  const now = new Date();
  const records = await Telemetry.find({
    orgId: req.tenant.orgId,
    ...scope,
    kind: "trace",
    traceId: scope.traceId ?? { $exists: true },
    at: { $gte: new Date(now.getTime() - hours * 3600000), $lte: now },
  })
    .sort({ at: -1 })
    .select("traceId serviceId at span.spanId span.status")
    .limit(listLimit + 1)
    .maxTimeMS(2500)
    .lean();
  const groups = new Map<
    string,
    { at: Date; services: Set<string>; spans: Set<string>; status: TraceStatus }
  >();
  for (const item of records.slice(0, listLimit)) {
    if (!item.traceId) continue;
    let group = groups.get(item.traceId);
    if (!group) {
      group = { at: item.at, services: new Set(), spans: new Set(), status: "unset" };
      groups.set(item.traceId, group);
    }
    group.services.add(item.serviceId);
    if (item.span) {
      group.spans.add(item.span.spanId);
      if (item.span.status === "error" || (item.span.status === "ok" && group.status === "unset"))
        group.status = item.span.status;
    }
  }
  const matches = [...groups].filter(([, group]) => !status || status === group.status);
  res.json({
    limited: records.length > listLimit || matches.length > 40,
    items: matches.slice(0, 40).map(([traceId, group]) => ({
      traceId,
      at: group.at,
      spanCount: group.spans.size,
      serviceCount: group.services.size,
      status: group.status,
    })),
  });
});

tracesRouter.get("/traces/:traceId", async (req, res) => {
  const { orgId } = req.tenant;
  const traceId = parse(traceIdentifier, req.params.traceId);
  const query = parse(z.object({ environment: environment.optional() }).strict(), req.query);
  const scope = { orgId, traceId, ...query };
  const [stored, logs] = await Promise.all([
    Telemetry.find({ ...scope, kind: "trace" })
      .sort({ at: 1 })
      .limit(detailLimit + 1)
      .maxTimeMS(2500)
      .lean(),
    Telemetry.find({ ...scope, kind: "log" })
      .sort({ at: -1 })
      .limit(24)
      .select("message level at")
      .maxTimeMS(2500)
      .lean(),
  ]);
  if (!stored.length) throw new HttpError(404, "Trace was not found in this scope.");
  const limited = stored.length > detailLimit;
  const records = stored.slice(0, detailLimit);
  const points = records.flatMap((record) => {
    if (!record.span) return [];
    return [
      {
        ...record.span,
        _id: record._id,
        at: record.at,
        serviceId: record.serviceId,
        message: record.message,
        attributes: record.attributes,
      },
    ];
  });
  const start = Math.min(...records.map((record) => record.at.getTime()));
  const end = Math.max(
    ...records.map((record) =>
      record.span
        ? Date.parse(record.span.endTimestamp)
        : record.at.getTime() + (record.durationMs ?? 0),
    ),
  );
  const serviceIds = [...new Set(records.map((record) => record.serviceId))];
  const [services, incidents] = await Promise.all([
    Services.find({ orgId, _id: { $in: serviceIds }, ...query })
      .select("name")
      .lean(),
    Incidents.find({
      orgId,
      ...query,
      serviceId: { $in: serviceIds },
      detectedAt: { $gte: new Date(start - fifteenMinutes), $lte: new Date(end + fifteenMinutes) },
    })
      .sort({ detectedAt: -1 })
      .limit(12)
      .select("title serviceName detectedAt")
      .maxTimeMS(2500)
      .lean(),
  ]);
  const result = reconstructTrace(
    points,
    new Map(services.map((service) => [service._id, service.name])),
  );
  res.json({
    traceId,
    at: new Date(start),
    end: new Date(end),
    elapsedMs: end - start,
    limited,
    spans: result.spans,
    complete: result.complete && !limited && points.length === records.length,
    legacyRecords: records.length - points.length,
    logs,
    incidents,
  });
});
