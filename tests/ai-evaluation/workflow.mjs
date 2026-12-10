import { writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";

const origin = "http://127.0.0.1:4000/api/v1";
async function call(path, method = "GET", body, token, expectedStatus) {
  const response = await fetch(origin + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (expectedStatus ? response.status !== expectedStatus : !response.ok)
    throw new Error(method + " " + path + " returned " + response.status);
  return response.json();
}
const session = await call("/demo/session", "POST");
const token = session.accessToken;
const [org] = await call("/orgs", "GET", undefined, token);
const root = "/orgs/" + org._id;
const investigationService = process.env.AI_WORKFLOW_SERVICE ?? "payments-service";
let incident;
for (let attempt = 0; attempt < 40; attempt++) {
  const incidents = await call(root + "/incidents", "GET", undefined, token);
  incident = incidents.items.find((item) => item.serviceName === investigationService);
  if (incident) break;
  await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!incident)
  throw new Error("Wait for simulated incident detection before running this fixture.");
const job = await call(
  root + "/incidents/" + incident._id + "/investigations",
  "POST",
  { configuration: "hybrid" },
  token,
);
const investigationPath = root + "/incidents/" + incident._id + "/investigations";
await call(investigationPath, "POST", { configuration: "hybrid" }, token, 409);
async function readJob(id = job._id) {
  const [record] = await call(root + "/investigations?record=" + id, "GET", undefined, token);
  return record;
}
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
for (let attempt = 0; attempt < 40; attempt++) {
  if ((await readJob()).state === "running") break;
  await pause(250);
}
if ((await readJob()).state !== "running") throw new Error("Live job did not become active");
const scenarioStart = performance.now();
const scenario = await call(root + "/demo/scenario", "POST", { scenario: "downtime" }, token);
let stored = false;
let detected = false;
const incidentsPath = root + "/incidents";
for (let attempt = 0; attempt < 60; attempt++) {
  const [run, incidents] = await Promise.all([
    call(root + "/demo/runs/" + scenario.jobId, "GET", undefined, token),
    call(incidentsPath, "GET", undefined, token),
  ]);
  stored = run.state === "stored";
  detected = incidents.items.some(
    (item) => item._id !== incident._id && item.serviceId === scenario.serviceId,
  );
  if (stored && detected) break;
  await pause(250);
}
const telemetryOverlap = {
  stored,
  detected,
  elapsedMs: Math.round(performance.now() - scenarioStart),
  investigationState: (await readJob()).state,
};
const benchmark = process.env.PERF_RECORDS
  ? new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ["tests/performance/load.mjs"], {
        stdio: "inherit",
      });
      child.once("error", reject);
      child.once("close", resolve);
    }).then(async (exitCode) => ({ exitCode, investigationState: (await readJob()).state }))
  : Promise.resolve(null);
let record;
const dashboardMs = [];
for (let attempt = 0; attempt < 160; attempt++) {
  record = await readJob();
  if (["completed", "failed", "cancelled"].includes(record.state)) break;
  if (attempt % 10 === 0) {
    const started = performance.now();
    await call(root + "/dashboard", "GET", undefined, token);
    dashboardMs.push(Math.round(performance.now() - started));
  }
  await pause(1500);
}
const benchmarkResult = await benchmark;
let cancellation = null;
if (
  process.env.VERIFY_AI_CANCELLATION === "true" &&
  ["completed", "failed"].includes(record.state)
) {
  const start = () => call(investigationPath, "POST", { configuration: "hybrid" }, token);
  const cancel = (id) => call(root + "/investigations/" + id, "PATCH", { action: "cancel" }, token);
  const active = await start();
  for (let attempt = 0; attempt < 40; attempt++) {
    if ((await readJob(active._id)).state === "running") break;
    await pause(250);
  }
  if ((await readJob(active._id)).state !== "running")
    throw new Error("Cancellation fixture did not become active");
  await cancel(active._id);
  const retry = await start();
  await cancel(retry._id);
  await pause(2000);
  const [previous, replacement] = await Promise.all([readJob(active._id), readJob(retry._id)]);
  cancellation = {
    active: previous.state,
    replacement: replacement.state,
    persistedReport: Boolean(previous.report || replacement.report),
  };
}
const result = {
  service: investigationService,
  state: record.state,
  failure: record.failure,
  mode: record.mode,
  configuration: record.configuration,
  model: record.model,
  verification: record.verification,
  elapsedMs: record.elapsedMs,
  tools: record.tools,
  report: record.report,
  dashboardMs,
  duplicateRejected: true,
  telemetryOverlap,
  benchmark: benchmarkResult,
  cancellation,
};
await writeFile(
  process.env.AI_WORKFLOW_OUTPUT ?? ".runtime/ai-live-workflow.json",
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result, null, 2));
if (
  record.state !== "completed" ||
  record.mode !== "ollama" ||
  !stored ||
  !detected ||
  telemetryOverlap.investigationState !== "running" ||
  (benchmarkResult && benchmarkResult.exitCode !== 0) ||
  (cancellation &&
    (cancellation.active !== "cancelled" ||
      cancellation.replacement !== "cancelled" ||
      cancellation.persistedReport))
)
  process.exitCode = 1;
