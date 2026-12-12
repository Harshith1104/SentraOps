import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as pause } from "node:timers/promises";

const endpoint = "http://127.0.0.1:15173";
const origin = "https://demo.example.test";
const request = (path, token, body) =>
  fetch(endpoint + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      origin,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
async function until(check, label, seconds = 90) {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await pause(750);
  }
  throw new Error(`Timed out waiting for ${label}.`);
}
const ready = () =>
  request("/__ready").then(
    (res) => res.ok,
    () => false,
  );
await until(ready, "all compact services to become ready", 180);
const landing = await request("/");
assert.match(await landing.text(), /<title>SentraOps/);
assert.equal((await request("/incidents")).status, 200);
assert.equal((await request("/assets/missing.js")).status, 404);
assert.deepEqual(await (await request("/api/v1/demo/availability")).json(), {
  enabled: true,
  dedicated: true,
});

const socket = new WebSocket(
  endpoint.replace("http:", "ws:") + "/socket.io/?EIO=4&transport=websocket",
);
try {
  const event = await Promise.race([
    new Promise((resolve, reject) => {
      socket.addEventListener("message", resolve, { once: true });
      socket.addEventListener("error", () => reject(new Error("WebSocket upgrade failed")), {
        once: true,
      });
    }),
    pause(10000, undefined, { ref: false }),
  ]);
  assert.match(String(event?.data), /^0\{/);
} finally {
  socket.close();
}

async function guest() {
  const response = await request("/api/v1/demo/session", null, {});
  assert.equal(response.status, 201);
  assert.match(response.headers.get("set-cookie"), /; Secure/);
  const { accessToken } = await response.json();
  const [org] = await (await request("/api/v1/orgs", accessToken)).json();
  assert.ok(org.demo);
  return { token: accessToken, orgId: org._id };
}
const session = await guest();
const outsider = await guest();
const root = "/api/v1/orgs/" + session.orgId;
assert.equal((await request(root + "/incidents", outsider.token)).status, 404);
const scenario = await request(root + "/demo/scenario", session.token, {
  scenario: "database_timeout",
});
assert.equal(scenario.status, 202);
const { serviceId } = await scenario.json();
const incident = await until(async () => {
  const { items } = await (
    await request(root + "/incidents?serviceId=" + serviceId, session.token)
  ).json();
  return items.find((entry) => entry.title === "Database connectivity failure");
}, "persisted simulated incident");
const investigation = await request(
  root + "/incidents/" + incident._id + "/investigations",
  session.token,
  { configuration: "agentic" },
);
assert.equal(investigation.status, 202);
const { _id: reportId } = await investigation.json();
const reportPath = root + "/investigations?record=" + reportId;
const report = await until(async () => {
  const [record] = await (await request(reportPath, session.token)).json();
  assert.notEqual(record?.state, "failed");
  return record?.state === "completed" ? record : undefined;
}, "persisted deterministic investigation");
assert.equal(report.mode, "deterministic");
assert.ok(report.report.hypotheses.some((entry) => entry.supporting.length > 0));

const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", timeout: 70000 }).trim();
console.log(
  "Compact container memory peak (bytes):",
  docker("exec", "sentraops-compact-ci", "cat", "/sys/fs/cgroup/memory.peak"),
);
docker("restart", "--timeout", "50", "sentraops-compact-ci");
await until(ready, "compact services after restart", 120);
const [restored] = await (await request(reportPath, session.token)).json();
assert.equal(restored._id, reportId);
assert.equal(restored.state, "completed");
console.log(
  "Compact readiness, WebSocket upgrade, isolated guests, queue execution and restart persistence verified.",
);
