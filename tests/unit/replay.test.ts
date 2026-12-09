import { expect, test } from "vitest";
import { orderReplay, replayFrames, type ReplayEvent } from "../../packages/shared/replay.js";

test("orders recorded events consistently when time stamps tie", () => {
  const at = "2026-12-09T12:00:00.000Z";
  const event = (id: string, kind: ReplayEvent["kind"]): ReplayEvent => ({
    id,
    kind,
    at,
    title: id,
  });
  const events = [event("b", "incident"), event("c", "deployment"), event("a", "incident")];
  expect(orderReplay(events).map(({ id }) => id)).toEqual(["c", "a", "b"]);
  expect(events.map(({ id }) => id)).toEqual(["b", "c", "a"]);
});

test("reconstructs only the lifecycle, recovery and request observations recorded at each cursor", () => {
  const at = "2026-12-09T12:00:00.000Z";
  const base = { at, title: "Recorded event" };
  const requests = {
    ...base,
    kind: "telemetry",
    id: "2",
    requests: { total: 10, failures: 2, meanLatencyMs: 324 },
  } as const;
  const events: ReplayEvent[] = [
    { ...base, kind: "deployment", id: "0" },
    { ...base, kind: "incident", id: "1", status: "open", signal: "fault" },
    requests,
    { ...base, kind: "remediation", id: "3", remediation: "succeeded" },
    { ...base, kind: "incident", id: "4", signal: "recovered" },
    { ...base, kind: "incident", id: "5", status: "resolved" },
  ];
  const frames = replayFrames(events);
  expect(frames[0]).toEqual({
    status: undefined,
    signal: undefined,
    sample: undefined,
    remediation: undefined,
  });
  expect(frames[2]).toMatchObject({
    status: "open",
    sample: requests,
    signal: { signal: "fault" },
  });
  expect(frames[2].remediation).toBeUndefined();
  expect(frames[3]).toMatchObject({ status: "open", remediation: "succeeded" });
  expect(frames[5]).toMatchObject({
    status: "resolved",
    remediation: "succeeded",
    signal: { signal: "recovered" },
  });
});
