import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const endpoint = "http://127.0.0.1:15173/api/v1";
const request = (path, token, method = "GET", body) =>
  fetch(endpoint + path, {
    method,
    headers: {
      origin: "https://demo.example.test",
      ...(token ? { authorization: "Bearer " + token } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
assert.equal((await request("/auth/register", null, "POST")).status, 403);
assert.equal((await request("/ingest/telemetry", null, "POST")).status, 403);

async function guest() {
  const created = await request("/demo/session", null, "POST");
  assert.equal(created.status, 201);
  assert.match(created.headers.get("set-cookie"), /; Secure/);
  const { accessToken } = await created.json();
  const result = await request("/orgs", accessToken);
  assert.equal(result.status, 200);
  const [workspace] = await result.json();
  assert.ok(workspace.demo);
  return { orgId: workspace._id, token: accessToken };
}

const [first, second] = await Promise.all([guest(), guest()]);
assert.notEqual(first.orgId, second.orgId);
assert.equal((await request(`/orgs/${first.orgId}/applications`, second.token)).status, 404);
assert.equal((await request(`/orgs/${second.orgId}/incidents`, first.token)).status, 404);
assert.equal((await request(`/orgs/${first.orgId}/applications`, first.token)).status, 200);
const compose = (...args) =>
  execFileSync("bash", ["scripts/free-demo.sh", "compose", ...args], { encoding: "utf8" }).trim();
const { services } = JSON.parse(compose("config", "--format", "json"));
for (const name of ["mongo", "redis", "api", "ai", "worker"])
  assert.equal(services[name].ports?.length ?? 0, 0);
assert.equal(services.web.ports[0].host_ip, "127.0.0.1");
assert.match(
  compose("exec", "-T", "redis", "sh", "-ec", "unset REDISCLI_AUTH; redis-cli ping"),
  /NOAUTH/,
);
function fillQuota(namespace, subject, limit) {
  const suffix = createHash("sha256").update(subject).digest("hex");
  const key = `sentraops-free-demo:quota:${namespace}:${suffix}`;
  assert.equal(
    compose("exec", "-T", "redis", "redis-cli", "SET", key, String(limit), "EX", "60"),
    "OK",
  );
}
fillQuota("public-demo", "global", 60);
assert.equal((await request("/demo/session", null, "POST")).status, 429);
fillQuota("demo-scenario", first.orgId, 12);
assert.equal(
  (
    await request(`/orgs/${first.orgId}/demo/scenario`, first.token, "POST", {
      scenario: "downtime",
    })
  ).status,
  429,
);
console.log("Isolated guests, quotas, secure cookies and private data ports verified.");
