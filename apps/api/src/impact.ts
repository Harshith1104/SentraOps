import { Router } from "express";
import { z } from "zod";
import { id } from "../../../packages/shared/contracts.js";
import type { ImpactPath, ImpactService } from "../../../packages/shared/impact.js";
import { Incidents, Services, Telemetry } from "./db.js";
import { findOr404, HttpError, parse } from "./runtime.js";

type Node = ImpactService & { dependencyIds?: string[]; lastHeartbeat?: Date };
const scopeLimit = 500;
const pathLimit = 40;
const observedLimit = 300;

export function analyzeDependencies(nodes: Node[], roots: string[]) {
  const services = new Map(nodes.map((node) => [node._id, node]));
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  let omitted = false;
  for (const node of nodes) {
    const local = new Set<string>();
    for (const dependency of node.dependencyIds ?? []) {
      if (!services.has(dependency)) omitted = true;
      else if (!local.has(dependency)) {
        local.add(dependency);
        const callers = incoming.get(dependency);
        if (callers) callers.push(node._id);
        else incoming.set(dependency, [node._id]);
      }
    }
    outgoing.set(node._id, [...local]);
  }
  function walk(edges: Map<string, string[]>) {
    const queue = [...new Set(roots.filter((root) => services.has(root)))];
    const rootCount = queue.length;
    const previous = new Map<string, string | null>(queue.map((root) => [root, null]));
    for (let cursor = 0; cursor < queue.length; cursor++) {
      for (const next of edges.get(queue[cursor]) ?? []) {
        if (previous.has(next)) continue;
        previous.set(next, queue[cursor]);
        queue.push(next);
      }
    }
    return {
      reached: queue.slice(rootCount),
      path: (target: string) => {
        const result: string[] = [];
        let next: string | null | undefined = target;
        while (next && previous.has(next)) {
          result.push(next);
          next = previous.get(next);
        }
        return result;
      },
    };
  }
  const dependencies = walk(outgoing);
  const dependents = walk(incoming);
  const remaining = new Map<string, number>();
  const ready: string[] = [];
  for (const node of nodes) {
    const degree = incoming.get(node._id)?.length ?? 0;
    remaining.set(node._id, degree);
    if (!degree) ready.push(node._id);
  }
  for (let cursor = 0; cursor < ready.length; cursor++) {
    for (const endpoint of outgoing.get(ready[cursor]) ?? []) {
      const degree = (remaining.get(endpoint) ?? 0) - 1;
      remaining.set(endpoint, degree);
      if (degree === 0) ready.push(endpoint);
    }
  }
  return {
    services,
    outgoing,
    dependencies,
    dependents,
    omitted,
    cycle: ready.length !== services.size,
  };
}

export async function impactScope(orgId: string, seeds: Node[]) {
  const scope = { orgId, environment: seeds[0].environment };
  const more = await Services.find({ ...scope, _id: { $nin: seeds.map((seed) => seed._id) } })
    .select("name environment health dependencyIds lastHeartbeat")
    .sort({ _id: 1 })
    .limit(scopeLimit + 1 - seeds.length)
    .maxTimeMS(2000)
    .lean();
  const graph = analyzeDependencies(
    [...seeds, ...more.slice(0, scopeLimit - seeds.length)],
    seeds.map((seed) => seed._id),
  );
  return { graph, scope, capped: more.length + seeds.length > scopeLimit };
}

const queryInput = z
  .object({
    serviceId: z.preprocess(
      (value) => (typeof value === "string" ? [value] : value),
      z.array(id).min(1).max(5),
    ),
    incidentId: id.optional(),
  })
  .strict();

export const impactRouter = Router();
impactRouter.get("/topology/impact", async (req, res) => {
  const { orgId } = req.tenant;
  const { serviceId, incidentId } = parse(queryInput, req.query);
  const ids = [...new Set(serviceId)];
  const seeds = await Services.find({ orgId, _id: { $in: ids } })
    .select("name environment health dependencyIds")
    .lean();
  if (seeds.length !== ids.length)
    throw new HttpError(404, "One or more services are unavailable.");
  if (seeds.some((seed) => seed.environment !== seeds[0].environment))
    throw new HttpError(422, "Select services in the same environment.");
  const incident = incidentId
    ? await findOr404(
        Incidents.findOne({
          orgId,
          _id: incidentId,
          serviceId: { $in: ids },
          environment: seeds[0].environment,
        })
          .select("title detectedAt")
          .lean(),
      )
    : undefined;
  const { graph, scope, capped } = await impactScope(orgId, seeds);
  const dependents = graph.dependents.reached.slice(0, pathLimit);
  const dependencies = graph.dependencies.reached.slice(0, pathLimit);
  const visible = new Set([...ids, ...dependents, ...dependencies]);
  const now = Date.now();
  const from = incident ? incident.detectedAt.getTime() - 15 * 60_000 : now - 3600000;
  const until = incident ? Math.min(now, incident.detectedAt.getTime() + 15 * 60_000) : now;
  const [activeIncidents, spans] = await Promise.all([
    Incidents.find({ ...scope, active: true, serviceId: { $in: [...visible] } })
      .select("serviceId title")
      .sort({ detectedAt: -1 })
      .limit(250)
      .lean(),
    Telemetry.find({
      ...scope,
      kind: "trace",
      "span.spanId": { $exists: true },
      at: { $gte: new Date(from), $lte: new Date(until) },
    })
      .select("traceId span.spanId span.parentSpanId serviceId")
      .sort({ at: -1 })
      .limit(observedLimit + 1)
      .maxTimeMS(2000)
      .lean(),
  ]);
  const incidents = new Map<string, { _id: string; title: string }>();
  for (const item of activeIncidents)
    if (!incidents.has(item.serviceId))
      incidents.set(item.serviceId, { _id: item._id, title: item.title });
  const present = (serviceId: string) => {
    const { _id, name, environment, health } = graph.services.get(serviceId)!;
    return { _id, name, environment, health, incident: incidents.get(serviceId) };
  };
  const observed = new Map<
    string,
    { caller: string; callee: string; traceId: string; declared: boolean }
  >();
  const evidence = spans.slice(0, observedLimit);
  const parents = new Map(
    evidence.map((item) => [item.traceId + ":" + item.span?.spanId, item.serviceId]),
  );
  for (const item of evidence) {
    if (!item.traceId || !item.span?.parentSpanId) continue;
    const caller = parents.get(item.traceId + ":" + item.span.parentSpanId);
    if (
      !caller ||
      caller === item.serviceId ||
      (!visible.has(caller) && !visible.has(item.serviceId))
    )
      continue;
    const callerNode = graph.services.get(caller);
    const callee = graph.services.get(item.serviceId);
    if (!callerNode || !callee || observed.has(caller + ":" + callee._id)) continue;
    observed.set(caller + ":" + callee._id, {
      caller: callerNode.name,
      callee: callee.name,
      traceId: item.traceId,
      declared: graph.outgoing.get(caller)?.includes(callee._id) ?? false,
    });
  }
  function responsePaths(
    targets: string[],
    search: ReturnType<typeof analyzeDependencies>["dependents"],
    reverse: boolean,
  ): ImpactPath[] {
    return targets.map((target) => ({
      service: present(target),
      path: (reverse ? search.path(target).reverse() : search.path(target)).map((service) => ({
        _id: service,
        name: graph.services.get(service)!.name,
      })),
    }));
  }
  res.json({
    focus: ids.map(present),
    dependents: responsePaths(dependents, graph.dependents, false),
    dependencies: responsePaths(dependencies, graph.dependencies, true),
    observed: [...observed.values()].slice(0, 20),
    cycle: graph.cycle,
    limited:
      capped ||
      graph.omitted ||
      graph.dependents.reached.length > pathLimit ||
      graph.dependencies.reached.length > pathLimit,
    observedLimited: spans.length > observedLimit || observed.size > 20,
    incident: incident ? { _id: incident._id, title: incident.title } : undefined,
  });
});
