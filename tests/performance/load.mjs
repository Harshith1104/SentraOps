import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";

const base = new URL(process.env.PERF_API_URL ?? "http://127.0.0.1:4000");
if (base.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))
  throw new Error("The load script requires a loopback development API.");
const api = new URL("/api/v1/", base);
async function call(path, method = "GET", body, token) {
  const response = await fetch(new URL(path, api), {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(method + " " + path + " returned " + response.status);
  return response.json();
}
async function load(count, concurrency, task) {
  const times = [];
  const failures = [];
  let submitted = 0;
  const started = performance.now();
  async function client() {
    while (submitted < count) {
      const current = submitted++;
      const begin = performance.now();
      try {
        await task(current);
      } catch (error) {
        failures.push(error.message);
      }
      times.push(performance.now() - begin);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, client));
  const seconds = (performance.now() - started) / 1000;
  times.sort((a, b) => a - b);
  const p = (fraction) => Number(times[Math.ceil(times.length * fraction) - 1].toFixed(2));
  return {
    count,
    concurrency,
    seconds: Number(seconds.toFixed(3)),
    requestsPerSecond: Number((count / seconds).toFixed(2)),
    errors: failures.length,
    errorRatePercent: Number(((100 * failures.length) / count).toFixed(2)),
    p50Ms: p(0.5),
    p95Ms: p(0.95),
    p99Ms: p(0.99),
    ...(failures.length ? { firstFailure: failures[0] } : {}),
  };
}
const users = await Promise.all(
  Array.from({ length: 4 }, (_, index) =>
    call("auth/register", "POST", {
      name: "Load Test " + index,
      email: "perf-" + randomUUID() + "@example.test",
      password: "Local performance fixture 2026!",
    }),
  ),
);
const token = users[0].accessToken;
const org = await call(
  "orgs",
  "POST",
  { name: "Performance fixture " + randomUUID().slice(0, 6) },
  token,
);
const workspace = "orgs/" + org._id + "/";
for (const user of users.slice(1)) {
  const invitation = await call(
    workspace + "settings/invitations",
    "POST",
    { email: user.user.email, role: "viewer" },
    token,
  );
  await call("orgs/invitations/accept", "POST", { token: invitation.token }, user.accessToken);
}
const { application, key } = await call(
  workspace + "applications",
  "POST",
  { name: "Benchmark application" },
  token,
);
const service = await call(
  workspace + "services",
  "POST",
  { appId: application._id, name: "benchmark-service", environment: "development", type: "api" },
  token,
);
const scale = process.env.PERF_RECORDS === "100000";
const targets = [{ serviceId: service._id, key: key.value }];
if (scale) {
  for (let app = 1; app <= 4; app++) {
    const registration =
      app === 1
        ? { application, key }
        : await call(
            workspace + "applications",
            "POST",
            { name: "Benchmark application " + app },
            token,
          );
    const first = app === 1 ? 2 : 1;
    for (let index = first; index <= 2; index++) {
      const entry = await call(
        workspace + "services",
        "POST",
        {
          appId: registration.application._id,
          name: "benchmark-service-" + index,
          environment: "development",
          type: "api",
        },
        token,
      );
      targets.push({ serviceId: entry._id, key: registration.key.value });
    }
  }
}
const large = process.env.PERF_RECORDS === "10000";
const totalBatches = scale ? 200 : large ? 50 : 40;
const batchSize = scale ? 500 : large ? 200 : 20;
const goal = totalBatches * batchSize;
const data = Array.from({ length: totalBatches }, (_, index) => ({
  events: Array.from({ length: batchSize }, () => ({
    eventId: randomUUID(),
    serviceId: targets[index % targets.length].serviceId,
    timestamp: new Date().toISOString(),
    kind: "request",
    statusCode: 200,
    durationMs: 125,
  })),
}));
const before = performance.now();
const ingestion = await load(totalBatches, 4, (index) =>
  call("ingest/telemetry", "POST", data[index], targets[index % targets.length].key),
);
let records = 0;
const expected = (totalBatches - ingestion.errors) * batchSize;
for (let index = 0; index < 80 && records < expected; index++) {
  if (scale) {
    // Each service is below the dashboard sample cap. Sum the individual authoritative counts.
    const scoped = await Promise.all(
      targets.map(({ serviceId }) =>
        call(workspace + "dashboard?serviceId=" + serviceId, "GET", undefined, token),
      ),
    );
    records = scoped.reduce((sum, item) => sum + item.totals.requests, 0);
  } else {
    records = (await call(workspace + "dashboard", "GET", undefined, token)).totals.requests;
  }
  if (records < expected) await new Promise((resolve) => setTimeout(resolve, 250));
}
const workerCatchupMs = Number((performance.now() - before).toFixed(2));
const dashboard = await load(120, 8, (index) =>
  call(workspace + "dashboard?hours=24", "GET", undefined, users[index % users.length].accessToken),
);
console.log(
  JSON.stringify(
    {
      api: base.origin,
      batchSize,
      telemetrySubmitted: goal,
      telemetryStored: records,
      ...(scale ? { applications: 4, services: targets.length, dashboardSampleLimit: 30000 } : {}),
      workerCatchupMs,
      ingestion,
      dashboard,
    },
    null,
    2,
  ),
);
if (records !== goal || ingestion.errors || dashboard.errors) process.exitCode = 1;
