import { expect, test } from "vitest";
import { compareRelease } from "../../apps/api/src/deployment-impact.js";

test("reports a possible regression when either measured threshold is crossed", () => {
  const before = { requests: 100, failures: 2, latencyMs: 180 };
  expect(compareRelease(before, { requests: 100, failures: 7, latencyMs: 230 })).toEqual({
    state: "possible_regression",
    errorChangePoints: 5,
    latencyChangeMs: 50,
    signals: ["error_rate", "latency"],
  });
  expect(compareRelease(before, { requests: 100, failures: 6, latencyMs: 222 }).state).toBe(
    "no_threshold_crossed",
  );
});

test("withholds comparisons when either window is undersampled or the event is solely a commit", () => {
  const before = { requests: 19, failures: 0, latencyMs: 100 };
  const after = { requests: 100, failures: 90, latencyMs: 800 };
  expect(compareRelease(before, after)).toMatchObject({
    state: "insufficient_data",
    errorChangePoints: null,
    latencyChangeMs: null,
    signals: [],
  });
  expect(compareRelease({ ...before, requests: 100 }, after, true).state).toBe("commit_only");
});
