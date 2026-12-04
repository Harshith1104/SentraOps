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
const cases = [
  {
    title: "DNS resolver recovery",
    text: "Inspect EAI_AGAIN lookup failures and resolver health before retrying carrier requests.",
    query: "EAI_AGAIN DNS lookup",
  },
  {
    title: "Certificate expiry",
    text: "TLS handshake rejection can follow expired certificate chains. Inspect certificate validity.",
    query: "TLS certificate expired",
  },
  {
    title: "Worker memory exhaustion",
    text: "Review cgroup limits and OOMKilled events. Compare RSS with container memory headroom.",
    query: "OOMKilled memory cgroup",
  },
  {
    title: "Database deadlock",
    text: "Inspect aborted transactions and database lock wait graphs for invoice update deadlocks.",
    query: "invoice deadlock transactions",
  },
];
for (const item of cases) {
  const record = await call(
    path,
    "POST",
    { title: item.title, kind: "markdown", text: item.text, tags: ["simulated"] },
    token,
  );
  item.id = record._id;
}
const results = [];
for (const item of cases) {
  let found;
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await call(
      path + "?q=" + encodeURIComponent(item.query),
      "GET",
      undefined,
      token,
    );
    if (response.items?.length) {
      found = response;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const rank = found?.items.findIndex((entry) => entry.documentId === item.id) ?? -1;
  results.push({ query: item.query, mode: found?.mode, rank: rank < 0 ? null : rank + 1 });
}
const output = {
  dataset: "Four isolated synthetic documents with exact technical terms",
  recallAt4: results.filter((item) => item.rank && item.rank <= 4).length / cases.length,
  mrr: results.reduce((sum, item) => sum + (item.rank ? 1 / item.rank : 0), 0) / cases.length,
  results,
};
await writeFile(".runtime/ai-retrieval.json", JSON.stringify(output, null, 2));
console.log(JSON.stringify(output, null, 2));
