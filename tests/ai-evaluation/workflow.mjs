import { writeFile } from "node:fs/promises";

const origin = "http://127.0.0.1:4000/api/v1";
async function call(path, method = "GET", body, token) {
  const response = await fetch(origin + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Local workflow returned " + response.status);
  return response.json();
}
const session = await call("/demo/session", "POST");
const token = session.accessToken;
const [org] = await call("/orgs", "GET", undefined, token);
const root = "/orgs/" + org._id;
let incident;
for (let attempt = 0; attempt < 40; attempt++) {
  const incidents = await call(root + "/incidents", "GET", undefined, token);
  incident = incidents.items[0];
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
let record;
const dashboardMs = [];
for (let attempt = 0; attempt < 160; attempt++) {
  [record] = await call(root + "/investigations?record=" + job._id, "GET", undefined, token);
  if (["completed", "failed", "cancelled"].includes(record.state)) break;
  if (attempt % 10 === 0) {
    const started = performance.now();
    await call(root + "/dashboard", "GET", undefined, token);
    dashboardMs.push(Math.round(performance.now() - started));
  }
  await new Promise((resolve) => setTimeout(resolve, 1500));
}
const result = {
  state: record.state,
  mode: record.mode,
  configuration: record.configuration,
  model: record.model,
  verification: record.verification,
  elapsedMs: record.elapsedMs,
  tools: record.tools,
  report: record.report,
  dashboardMs,
};
await writeFile(".runtime/ai-live-workflow.json", JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
if (record.state !== "completed" || record.mode === "deterministic") process.exitCode = 1;
