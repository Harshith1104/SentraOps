import { expect, test } from "vitest";
import { burnState, measureSlo } from "../../apps/api/src/reliability.js";
import { objectiveInput } from "../../packages/shared/reliability.js";

test("derives the SLI, budget remaining and burn from eligible request counts", () => {
  expect(measureSlo(60, 1000, 5, 99, 8)).toMatchObject({
    sliPercent: 99.5,
    allowedBad: 10,
    budgetConsumed: 0.5,
    remainingBad: 5,
    burnRate: 0.5,
  });
  expect(measureSlo(60, 100, 2, 99, 8)).toMatchObject({
    sliPercent: 98,
    budgetConsumed: 2,
    remainingBad: 0,
    burnRate: 2,
  });
});

test("requires eligible samples and both burn windows", () => {
  for (const count of [0, 4])
    expect(measureSlo(5, count, 0, 99, 5)).toMatchObject({
      total: count,
      sliPercent: null,
      budgetConsumed: null,
      burnRate: null,
    });
  expect(burnState(30, 5.9, 6)).toBe("normal");
  expect(burnState(null, 20, 6)).toBe("insufficient");
  expect(burnState(6, 6, 6)).toBe("breached");
});

test("requires a measurable risk budget and an explicit latency limit", () => {
  const base = {
    name: "Simulated latency objective",
    serviceId: "68d0caaa-b752-4a71-8da7-72b0f138973b",
    indicator: "latency",
    latencyMs: 200,
    targetPercent: 99.9,
    windowHours: 168,
    minSamples: 10,
    alertsEnabled: true,
  };
  expect(objectiveInput.safeParse(base).success).toBe(true);
  for (const mutation of [{ targetPercent: 100 }, { latencyMs: null }, { windowHours: 999 }])
    expect(objectiveInput.safeParse({ ...base, ...mutation }).success).toBe(false);
});
