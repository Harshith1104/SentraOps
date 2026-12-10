const api = new URL("/api/v1/", process.env.PERF_API_URL ?? "http://127.0.0.1:4000");
if (api.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(api.hostname))
  throw new Error("The expansion benchmark requires a loopback demo API.");

async function request(path, token, body) {
  const response = await fetch(new URL(path, api), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(path + " returned " + response.status);
  return response.json();
}

const { accessToken } = await request("demo/session", undefined, {});
const get = (path) => request(path, accessToken);
const [org] = await get("orgs");
const root = "orgs/" + org._id + "/";
const [objective] = await get(root + "reliability/objectives");
const { serviceId } = await request(root + "demo/scenario", accessToken, {
  scenario: "database_timeout",
});
let incident;
let trace;
for (let attempt = 0; attempt < 40 && (!incident || !trace); attempt++) {
  const [incidents, traces] = await Promise.all([
    get(root + "incidents?serviceId=" + serviceId),
    get(root + "traces?serviceId=" + serviceId),
  ]);
  incident = incidents.items.find(({ kind }) => kind === "database");
  trace = traces.items[0];
  if (!incident || !trace) await new Promise((resolve) => setTimeout(resolve, 250));
}
if (!incident || !trace || !objective)
  throw new Error("Simulated expansion fixture is incomplete.");

async function measure(path) {
  const times = [];
  const errors = [];
  const sample = await get(root + path);
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let iteration = 0; iteration < 8; iteration++) {
        const start = performance.now();
        try {
          await get(root + path);
        } catch (error) {
          errors.push(error.message);
          continue;
        }
        times.push(performance.now() - start);
      }
    }),
  );
  times.sort((a, b) => a - b);
  const percentile = (fraction) =>
    times.length ? Number(times[Math.ceil(times.length * fraction) - 1].toFixed(2)) : null;
  return {
    sample,
    requests: 32,
    concurrency: 4,
    errors: errors.length,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
  };
}

const { sample: traceSample, ...traceMetrics } = await measure("traces/" + trace.traceId);
const { sample: sloSample, ...sloMetrics } = await measure(
  "reliability/objectives/" + objective._id,
);
const { sample: replay, ...replayMetrics } = await measure("incidents/" + incident._id + "/replay");
console.log(
  JSON.stringify(
    {
      trace: { spanCount: trace.spanCount, limited: traceSample.limited, ...traceMetrics },
      reliability: { windowHours: sloSample.objective.windowHours, ...sloMetrics },
      replay: {
        eventCount: replay.events.length,
        limited: replay.limited || replay.telemetryLimited,
        ...replayMetrics,
      },
    },
    null,
    2,
  ),
);
if (traceMetrics.errors || sloMetrics.errors || replayMetrics.errors) process.exitCode = 1;
