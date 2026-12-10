import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";

const origin = "http://127.0.0.1:4000/api/v1";
async function call(path, method = "GET", body, token) {
  const result = await fetch(origin + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (!result.ok) throw new Error("Fixture request returned " + result.status);
  return result.json();
}
const session = await call("/auth/register", "POST", {
  name: "Simulated retrieval evaluator",
  email: randomUUID() + "@example.test",
  password: "Synthetic retrieval fixture 2026!",
});
const token = session.accessToken;
const org = await call("/orgs", "POST", { name: "Simulated retrieval evaluation" }, token);
const path = "/orgs/" + org._id + "/knowledge";
async function add(path, title, text) {
  return call(path, "POST", { title, kind: "markdown", text, tags: ["simulated"] }, token);
}
const cases = [
  {
    title: "DNS resolver recovery",
    text: "Inspect EAI_AGAIN lookup failures and resolver health before retrying carrier requests.",
    query: "upstream hostname lookup retries EAI_AGAIN",
  },
  {
    title: "Certificate expiry",
    text: "TLS handshake rejection can follow expired certificate chains. Inspect certificate validity.",
    query: "peer stopped accepting TLS handshake after expiry",
  },
  {
    title: "Worker memory exhaustion",
    text: "Review cgroup limits and OOMKilled events. Compare RSS with container memory headroom.",
    query: "container abruptly terminated cgroup OOMKilled",
  },
  {
    title: "Database deadlock",
    text: "Inspect aborted transactions and database lock wait graphs for invoice update deadlocks.",
    query: "invoice writes abort with database lock wait graph",
  },
];
for (const item of cases) {
  const record = await add(path, item.title, item.text);
  item.id = record._id;
}
const obsolete = await add(
  path,
  "EAI_AGAIN hostname lookup after retries",
  "Obsolete DNS guidance for repeated EAI_AGAIN hostname lookup failures.",
);
await add(
  path,
  "Gateway retries",
  "Configure repeated upstream retries after a TCP connect failure.",
);
await add(path, "TLS cipher negotiation", "A TLS handshake can fail because of a cipher mismatch.");
await add(
  path,
  "Worker eviction",
  "A container can be terminated during maintenance without OOMKilled.",
);
await add(path, "Invoice lock wait", "Inspect slow invoice reads before a lock wait timeout.");
const other = await call(
  "/orgs",
  "POST",
  { name: "Simulated separate retrieval workspace" },
  token,
);
const foreign = await add(
  "/orgs/" + other._id + "/knowledge",
  "Upstream hostname lookup retries EAI_AGAIN",
  "A separate workspace runbook uses the same failure signature.",
);
await call(
  path + "/" + obsolete._id,
  "PUT",
  {
    title: "Backup archive rotation",
    kind: "markdown",
    text: "Rotate archives after retention review.",
    tags: ["simulated"],
  },
  token,
);
async function waitForReady(path, id, version) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const { document } = await call(path + "?record=" + id, "GET", undefined, token);
    if (document?.state === "ready" && document.version === version) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Knowledge index did not process fixture " + id);
}
await Promise.all([
  ...cases.map((item) => waitForReady(path, item.id, 1)),
  waitForReady(path, obsolete._id, 2),
  waitForReady("/orgs/" + other._id + "/knowledge", foreign._id, 1),
]);
const results = [];
for (const item of cases) {
  const started = performance.now();
  const found = await call(path + "?q=" + encodeURIComponent(item.query), "GET", undefined, token);
  const elapsedMs = Number((performance.now() - started).toFixed(2));
  const rank = found.items.findIndex((entry) => entry.documentId === item.id);
  const invalid = found.items.some(
    (entry) =>
      entry.documentId === foreign._id ||
      (entry.documentId === obsolete._id && entry.version === 1),
  );
  results.push({
    query: item.query,
    mode: found.mode,
    rank: rank < 0 ? null : rank + 1,
    invalid,
    elapsedMs,
    contextCharacters: found.items.reduce((total, hit) => total + hit.text.length, 0),
  });
}
const recallAt4 = results.filter((item) => item.rank && item.rank <= 4).length / cases.length;
const output = {
  dataset: "Four simulated queries among similar, superseded and foreign documents",
  recallAt4,
  precisionAt4: recallAt4 / 4,
  mrr: results.reduce((sum, item) => sum + (item.rank ? 1 / item.rank : 0), 0) / cases.length,
  p95Ms: Math.max(...results.map(({ elapsedMs }) => elapsedMs)),
  results,
};
await writeFile(
  process.env.RETRIEVAL_OUTPUT ?? ".runtime/release-retrieval.json",
  JSON.stringify(output, null, 2),
);
console.log(JSON.stringify(output, null, 2));
if (results.some((result) => result.invalid)) process.exitCode = 1;
