import { expect, test } from "vitest";
import { adaptiveLatency, evaluateRule } from "../../apps/api/src/detection.js";

const windowMs = 30000;
const cutoff = new Date("2026-12-10T00:00:00.000Z");
const samples = (durationMs: number) => Array.from({ length: 8 }, () => ({ durationMs }));
const history = (levels: number[]) =>
  levels.flatMap((duration, index) =>
    samples(duration).map((sample) => ({
      ...sample,
      at: new Date(cutoff.getTime() - index * windowMs - windowMs / 2),
    })),
  );
const baseline = history([100, 110, 105, 95, 100, 101, 104, 103, 1000]);

test("requires sufficient recent and historical measurements and excludes the guard boundary", () => {
  expect(
    adaptiveLatency(samples(300), history([90, 95, 100, 110, 115]), cutoff, windowMs, 8, 3.5)
      .enough,
  ).toBe(false);
  expect(adaptiveLatency([], baseline, cutoff, windowMs, 8, 3.5).enough).toBe(false);
  const future = samples(1600).map((sample) => ({ ...sample, at: new Date(cutoff) }));
  expect(
    adaptiveLatency(samples(300), [...baseline, ...future], cutoff, windowMs, 8, 3.5).breached,
  ).toBe(true);
});

test("detects gradual and abrupt degradation without absorbing a prior isolated spike", () => {
  const windows = [100, 119, 126, 145, 170, 190, 250, 700];
  const adaptive = windows.map(
    (level) => adaptiveLatency(samples(level), baseline, cutoff, windowMs, 8, 3.5).breached,
  );
  const staticRule = {
    kind: "latency",
    threshold: 650,
    minSamples: 8,
    windowSeconds: 30,
    cooldownSeconds: 90,
    severity: "high",
    enabled: true,
  } as const;
  const fixed = windows.map(
    (level) =>
      evaluateRule(
        staticRule,
        samples(level).map((sample) => ({ ...sample, kind: "request" })),
        null,
      ).breached,
  );
  expect(adaptive).toEqual([false, false, false, false, false, true, true, true]);
  expect(fixed.filter(Boolean)).toHaveLength(1);
  expect(adaptiveLatency(samples(100), baseline, cutoff, windowMs, 8, 3.5).breached).toBe(false);
});
