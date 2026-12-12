import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";

const endpoint = "http://127.0.0.1:15173";
const origin = "https://demo.example.test";
const request = (path, token, body, method = body === undefined ? "GET" : "POST") =>
  fetch(endpoint + path, {
    method,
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
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", timeout: 70000 }).trim();
const fixture = (script, ...args) =>
  docker("exec", "sentraops-compact-ci", "node", "--input-type=module", "-e", script, ...args);
const queueCommand = (action) =>
  fixture(
    `
    import { Queue } from "bullmq";
    import { Redis } from "ioredis";
    if (process.env.QUEUE_PREFIX !== "sentraops-compact-ci") throw new Error("Unsafe queue target");
    const redis = new Redis(process.env.REDIS_URL);
    const queue = new Queue("sentraops-compact-ci-ai", { connection: redis });
    try {
      if (process.argv[1] === "pause") await queue.pause();
      else if (process.argv[1] === "erase") await queue.obliterate({ force: true });
    } finally {
      await queue.close();
      redis.disconnect();
    }
  `,
    action,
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
queueCommand("pause");
const investigation = await request(
  root + "/incidents/" + incident._id + "/investigations",
  session.token,
  { configuration: "agentic" },
);
assert.equal(investigation.status, 202);
const { _id: reportId } = await investigation.json();
queueCommand("erase");
const reportPath = root + "/investigations?record=" + reportId;
const report = await until(async () => {
  const [record] = await (await request(reportPath, session.token)).json();
  assert.notEqual(record?.state, "failed");
  return record?.state === "completed" ? record : undefined;
}, "persisted deterministic investigation");
assert.equal(report.mode, "deterministic");
assert.ok(report.report.hypotheses.some((entry) => entry.supporting.length > 0));

const remediationPath = root + "/incidents/" + incident._id + "/remediations";
const proposalResult = await request(remediationPath, session.token, {
  action: "restore_simulated_service",
  requestId: randomUUID(),
  investigationId: reportId,
});
assert.equal(proposalResult.status, 201);
const proposal = await proposalResult.json();
const decisionPath = root + "/remediations/" + proposal._id;
assert.equal(
  (await request(decisionPath, session.token, { action: "validate" }, "PATCH")).status,
  200,
);
assert.equal(
  (
    await request(
      decisionPath,
      session.token,
      { action: "approve", binding: proposal.binding },
      "PATCH",
    )
  ).status,
  200,
);
const recovered = await until(async () => {
  const [state] = await (await request(remediationPath, session.token)).json();
  assert.notEqual(state?.state, "failed");
  return state?.state === "succeeded" ? state : undefined;
}, "persisted simulated recovery");
assert.equal(recovered.verification.healthyRequests, 32);

const replay = `
  import mongoose from "mongoose";
  import { DurableJobs } from "./dist/apps/api/src/db.js";
  const [orgId, remediationId, command] = process.argv.slice(1);
  if (process.env.QUEUE_PREFIX !== "sentraops-compact-ci") throw new Error("Unsafe replay target");
  await mongoose.connect(process.env.MONGO_URL, { autoIndex: false });
  const scope = { orgId, namespace: process.env.QUEUE_PREFIX, kind: "remediate", state: "stored" };
  if (command === "reset") {
    const { matchedCount } = await DurableJobs.updateOne(scope, {
      $set: { state: "queued", dispatchAt: new Date(), readyAt: new Date(), payload: { remediationId } },
      $unset: { expiresAt: 1 },
    });
    if (matchedCount !== 1) throw new Error("Missing completed remediation job");
  } else {
    console.log(await DurableJobs.countDocuments({ ...scope, attempts: 2 }));
  }
  await mongoose.disconnect();
`;
fixture(replay, session.orgId, proposal._id, "reset");
await until(
  () => fixture(replay, session.orgId, proposal._id, "check") === "1",
  "worker to acknowledge duplicate delivery",
);
const [afterReplay] = await (await request(remediationPath, session.token)).json();
assert.deepEqual(afterReplay.history, recovered.history);
assert.deepEqual(afterReplay.verification, recovered.verification);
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
  "Compact readiness, WebSocket upgrade, queue-loss recovery, duplicate remediation safety and restart persistence verified.",
);
