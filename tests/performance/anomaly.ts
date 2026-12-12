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

const workloads = [
  { name: "steady noisy", levels: [111, 96, 103, 122, 105, 90, 110, 118], faults: [] },
  {
    name: "sudden spike then recovery",
    levels: [100, 100, 550, 720, 101, 103, 100],
    faults: [2, 3],
  },
  {
    name: "gradual degradation",
    levels: [116, 143, 158, 176, 212, 286, 338, 506],
    faults: [3, 4, 5, 6, 7],
  },
  { name: "normal workload shift", levels: [100, 108, 138, 174, 179, 184, 177, 182], faults: [] },
  { name: "missing then recovered", levels: [100, null, 450, null, 106, 99, 110], faults: [2] },
  {
    name: "repeated anomalies",
    levels: [96, 700, 103, 100, 480, 102, 730, 101],
    faults: [1, 4, 6],
  },
];

const freshWorkloads = [
  {
    name: "quiet service becomes busier",
    levels: [105, 122, 151, 178, 180, 179, 188, 185],
    faults: [],
  },
  { name: "periodic batch bursts", levels: [100, 160, 107, 161, 113, 162, 102], faults: [] },
  { name: "abrupt database contention", levels: [113, 104, 410, 405, 118, 103], faults: [2, 3] },
  {
    name: "growing processing latency",
    levels: [104, 119, 146, 168, 199, 234, 278, 110],
    faults: [4, 5, 6],
  },
  {
    name: "interrupted telemetry with replayed faults",
    levels: [99, null, 390, 108, null, 520, 103],
    faults: [2, 5],
  },
  { name: "moderate isolated degradation", levels: [111, 110, 188, 103, 100, 109], faults: [2] },
];

function expanded(mode: "fixed" | "adaptive" | "confirmed", dataset = workloads) {
  const times: number[] = [];
  let hits = 0;
  let positives = 0;
  let negatives = 0;
  let falseAlerts = 0;
  let missing = 0;
  const delays: number[] = [];
  const missedEpisodes: string[] = [];
  for (const { name, levels, faults } of dataset) {
    const observed = [...history];
    const breached: boolean[] = [];
    let frozenAt: Date | undefined;
    let previous: ReturnType<typeof samples> = [];
    for (const [index, duration] of levels.entries()) {
      const start = new Date(anchor.getTime() + (index + 1) * windowMs);
      const window =
        duration === null
          ? []
          : samples(duration).map((entry, sample) => ({
              ...entry,
              durationMs: entry.durationMs + (sample % 13) - 6,
            }));
      const before = performance.now();
      const cutoff = frozenAt ?? new Date(start.getTime() - windowMs);
      const result =
        mode === "fixed"
          ? evaluateRule(rule, window, null)
          : adaptiveLatency(window, observed, cutoff, windowMs, 8, 3.5);
      if (mode === "confirmed" && !frozenAt && result.breached && result.value < 5.5) {
        const earlier = adaptiveLatency(previous, observed, cutoff, windowMs, 8, 3.5);
        result.breached =
          earlier.enough && earlier.value >= 1.75 && result.value - earlier.value >= 0.5;
      }
      times.push(performance.now() - before);
      breached.push(result.breached);
      if (result.enough)
        frozenAt = result.breached ? (frozenAt ?? new Date(start.getTime() - windowMs)) : undefined;
      previous = window;
      observed.push(
        ...window.map((sample) => ({ ...sample, at: new Date(start.getTime() + 5000) })),
      );
      if (duration === null) {
        missing++;
      } else if (faults.includes(index)) {
        positives++;
        if (result.breached) hits++;
      } else {
        negatives++;
        if (result.breached) falseAlerts++;
      }
    }
    for (const start of faults.filter((index) => !faults.includes(index - 1))) {
      let next = start;
      while (faults.includes(next) && !breached[next]) next++;
      if (faults.includes(next)) delays.push(((next - start) * windowMs) / 1000);
      else missedEpisodes.push(name);
    }
  }
  times.sort((a, b) => a - b);
  return {
    precision: hits / (hits + falseAlerts),
    recall: hits / positives,
    hits,
    positives,
    negatives,
    falseAlerts,
    missing,
    detectionDelaySeconds: delays,
    missedEpisodes,
    computeP95Ms: times[Math.ceil(0.95 * times.length) - 1],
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
        development: {
          fixed: expanded("fixed"),
          adaptive: expanded("adaptive"),
          confirmed: expanded("confirmed"),
        },
        heldOut: {
          fixed: expanded("fixed", freshWorkloads),
          adaptive: expanded("adaptive", freshWorkloads),
          confirmed: expanded("confirmed", freshWorkloads),
        },
      },
      null,
      2,
    ),
  );
} finally {
  await closeRuntime();
}
