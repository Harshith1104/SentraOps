import { expect, test } from "vitest";
import { reconstructTrace } from "../../apps/api/src/trace-explorer.js";

function span(spanId: string, start: number, end: number, parentSpanId?: string) {
  return {
    _id: spanId,
    spanId,
    parentSpanId,
    serviceId: spanId,
    name: spanId,
    kind: "server" as const,
    status: "ok" as const,
    at: new Date(start),
    endTimestamp: new Date(end).toISOString(),
  };
}

test("reconstructs out-of-order spans and excludes overlapping children only once", () => {
  const result = reconstructTrace(
    [span("b", 40, 80, "root"), span("root", 0, 100), span("a", 10, 70, "root")],
    new Map([["root", "Checkout"]]),
  );
  expect(result.complete).toBe(true);
  expect(result.spans.map((item) => item.spanId)).toEqual(["root", "a", "b"]);
  expect(result.spans[0]).toMatchObject({
    serviceName: "Checkout",
    durationMs: 100,
    exclusiveMs: 30,
  });
  expect(result.spans[2]).toMatchObject({ depth: 1, relationship: "child" });
});

test("flags missing parents, cycles, duplicate spans and mismatched clocks", () => {
  const result = reconstructTrace(
    [
      span("a", 0, 20, "b"),
      span("b", 15, 30, "a"),
      span("orphan", 0, 7, "missing"),
      span("skew", 25, 40, "b"),
      span("a", 1, 20),
    ],
    new Map(),
  );
  expect(result.complete).toBe(false);
  const rows = Object.fromEntries(result.spans.map((item) => [item.spanId, item]));
  expect(rows.a.relationship).toBe("cycle");
  expect(rows.b.relationship).toBe("cycle");
  expect(rows.orphan.relationship).toBe("missing_parent");
  expect(rows.skew.timingMismatch).toBe(true);
  expect(rows.b.exclusiveMs).toBe(10);
  expect(result.spans).toHaveLength(4);
});
