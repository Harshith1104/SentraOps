import { adaptiveLatency, evaluateRule } from "../../apps/api/src/detection.js";
import { closeRuntime } from "../../apps/api/src/runtime.js";

const windowMs = 30_000;
const anchor = new Date("2026-12-10T00:00:00.000Z");
const durations = [100, 119, 126, 145, 170, 190, 250, 700];
const truth = [false, false, false, false, false, true, true, true];
const samples = (durationMs: number) =>
  Array.from({ length: 120 }, () => ({ durationMs, kind: "request" as const }));
const history = [100, 110, 105, 95, 100, 101, 104, 103, 1000].flatMap((value, bucket) =>
  samples(value).map((sample) => ({
    ...sample,
    at: new Date(anchor.getTime() - bucket * windowMs - windowMs / 2),
  })),
);
const rule = {
  kind: "latency" as const,
  threshold: 650,
  minSamples: 8,
  windowSeconds: 30,
  cooldownSeconds: 90,
  severity: "high" as const,
  enabled: true,
};
const windows = durations.map(samples);
function verify(detect: (window: ReturnType<typeof samples>) => boolean) {
  for (let iteration = 0; iteration < 64; iteration++) windows.forEach(detect);
  const times: number[] = [];
  for (let iteration = 0; iteration < 512; iteration++) {
    for (const window of windows) {
      const before = performance.now();
      detect(window);
      times.push(performance.now() - before);
    }
  }
  const actual = windows.map(detect);
  const hits = actual.filter((value, index) => value && truth[index]).length;
  const falseAlerts = actual.filter((value, index) => value && !truth[index]).length;
  const firstHit = actual.findIndex((value, index) => value && truth[index]);
  const firstFault = truth.indexOf(true);
  times.sort((a, b) => a - b);
  return {
    precision: hits / (hits + falseAlerts),
    recall: hits / truth.filter(Boolean).length,
    falseAlerts,
    falsePositiveRate: falseAlerts / truth.filter((value) => !value).length,
    detectionDelaySeconds: firstHit < 0 ? null : ((firstHit - firstFault) * windowMs) / 1000,
    computeP95Ms: Number(times[Math.ceil(0.95 * times.length) - 1].toFixed(4)),
  };
}

try {
  console.log(
    JSON.stringify(
      {
        source: "Eight simulated windows, three labelled faults",
        fixed: verify((window) => evaluateRule(rule, window, null).breached),
        adaptive: verify(
          (window) => adaptiveLatency(window, history, anchor, windowMs, 8, 3.5).breached,
        ),
      },
      null,
      2,
    ),
  );
} finally {
  await closeRuntime();
}
