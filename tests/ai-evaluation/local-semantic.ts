import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { Chunks, Documents } from "../../apps/api/src/db.js";
import { indexDocument, retrieve } from "../../apps/api/src/knowledge.js";
import { localEmbeddings } from "../../apps/api/src/local-embeddings.js";
import { closeRuntime } from "../../apps/api/src/runtime.js";
import { env } from "../../packages/config/env.js";

const cases = [
  [
    "Resolver retry",
    "EAI_AGAIN on upstream DNS lookups calls for validating nameserver reachability.",
    "The app cannot translate a partner's hostname into a network address",
  ],
  [
    "Expired chain",
    "Compare notAfter and the current time when peer certificate validation rejects a TLS connection.",
    "Clients refuse to establish an encrypted channel after a credential's lifetime elapsed",
  ],
  [
    "Memory cgroup",
    "An OOMKilled process crossed the container's memory limit; inspect RSS and its working set.",
    "Kubernetes repeatedly kills workers that allocate more RAM than allowed",
  ],
  [
    "Row lock deadlock",
    "Competing writes wait in a cycle on invoice rows until the SQL server aborts a transaction.",
    "Two invoice changes each hold the resource the other one needs",
  ],
  [
    "Saturation of database pool",
    "When connection checkout times out and active connections match maxPoolSize, inspect pool utilization.",
    "Requests wait because every database socket is already borrowed",
  ],
  [
    "Queue acknowledgement lag",
    "Check broker unacknowledged deliveries when consumer processing exceeds the visibility timeout.",
    "Workers receive copies of jobs after taking too long to confirm delivery",
  ],
  [
    "Disk inode exhaustion",
    "A volume can have free gigabytes but ENOSPC on file creation when inodes are depleted.",
    "The volume has spare bytes yet cannot make any new files",
  ],
  [
    "Bridged network MTU",
    "Trace fragmented packets and PMTU black holes when larger TCP payloads stall.",
    "Tiny messages get across the tunnel but larger packets never arrive",
  ],
  [
    "CPU quota",
    "Inspect cfs throttled periods when the deployment reaches its container CPU quota.",
    "The scheduler periodically stops runnable work after it uses up permitted compute time",
  ],
  [
    "Clock skew",
    "Distributed timestamp drift can invalidate fresh JWTs through nbf and exp comparisons; check NTP.",
    "One machine thinks newly issued login tokens are from the future",
  ],
  [
    "Read replica lag",
    "Check replication apply delay when read-only queries see previous values immediately after primary writes.",
    "A report still displays yesterday's value just after saving an update",
  ],
  [
    "Circuit breaker open",
    "Open circuits stop calling a degraded upstream and move to half-open after a cooldown.",
    "The client rejects immediately instead of contacting the failing dependency",
  ],
  [
    "Outbound port exhaustion",
    "Local ephemeral ports in TIME_WAIT can exhaust new socket allocation under high churn.",
    "Opening fresh outbound connections fails after many brief TCP sessions",
  ],
  [
    "Slow query plan",
    "Compare query execution plans for a collection scan after the compound index was removed.",
    "A lookup now examines every document even though it returns only a few",
  ],
  [
    "Serverless cold start",
    "Inspect initialization duration and function instance reuse when the first invocation is slow.",
    "The initial request after an idle spell spends time booting the runtime",
  ],
  [
    "Cache stampede",
    "Simultaneous cache expiry launches duplicate expensive reads; use request coalescing.",
    "A popular item's TTL ends and hundreds of requests recompute it together",
  ],
  [
    "Schema rollout mismatch",
    "An older service version deserializes a field using the preceding incompatible event contract.",
    "A producer release publishes a format that a consumer deployed last week cannot decode",
  ],
  [
    "Object storage permissions",
    "AccessDenied during bucket uploads requires verifying IAM write permissions for the current role.",
    "The application can list files remotely but cannot put a file in the bucket",
  ],
  [
    "HTTP upstream rate limiting",
    "Honor Retry-After after HTTP 429 and cap exponential backoff.",
    "Partner limits the number of API calls and asks the client to wait",
  ],
  [
    "Scheduler admission quota",
    "A namespace ResourceQuota rejects new pods even when nodes have headroom.",
    "The orchestrator refuses another replica because the team used its allocated capacity",
  ],
  [
    "Worker connection lease",
    "A stale lock lease prevents another worker from claiming the synchronization job.",
    "The synchronization cannot begin because an earlier holder still owns the lock",
  ],
  [
    "Poison event",
    "Malformed payload retries return the same decoder error; send the record to a dead letter queue.",
    "Retrying the same unreadable message keeps preventing progress",
  ],
  [
    "Log shipping backpressure",
    "A blocked log exporter fills buffers and slows synchronous request logging.",
    "Requests become slower during failure of the system receiving application logs",
  ],
  [
    "Regional route failover",
    "Compare upstream health checks and routing weights after an availability zone stops serving.",
    "Traffic still goes to an unavailable region after one set of instances failed",
  ],
  [
    "Retry amplification",
    "Nested retries from gateway and worker multiply downstream attempts during a shared dependency outage.",
    "Both application tiers repeat every failing request and flood the dependency",
  ],
];

const host = new URL(env.MONGO_URL);
if (host.hostname !== "127.0.0.1" || !env.LOCAL_EMBEDDING_MODEL)
  throw new Error("Use loopback MongoDB and an explicit LOCAL_EMBEDDING_MODEL.");
await mongoose.connect(env.MONGO_URL, { dbName: "sentra_semantic_fixture_" + randomUUID() });
try {
  await Chunks.init();
  if (!(await localEmbeddings(["Simulated dependency timeout"], 15000)).length)
    throw new Error("The configured loopback embedding model did not return a vector.");
  const orgId = randomUUID();
  const otherOrg = randomUUID();
  async function add(orgId: string, title: string, text: string) {
    const doc = await Documents.create({
      orgId,
      title,
      text,
      version: 1,
      state: "pending",
      kind: "markdown",
      tags: ["simulated"],
    });
    await indexDocument(orgId, doc._id, 1);
    return doc._id;
  }
  const beforeMemory = process.memoryUsage().rss;
  const indexStart = performance.now();
  const indexed = [];
  for (const [title, text, query] of cases)
    indexed.push({ id: await add(orgId, title, text), query });
  const foreign = await add(otherOrg, cases[0][2], cases[0][2]);
  const obsolete = await add(orgId, cases[1][2], cases[1][2]);
  await Documents.updateOne({ orgId, _id: obsolete }, { version: 2 });
  const indexingMs = performance.now() - indexStart;
  const vectors = await Chunks.countDocuments({
    orgId,
    localEmbeddingModel: env.LOCAL_EMBEDDING_MODEL,
  });
  if (vectors !== cases.length + 1) throw new Error(`The local model indexed ${vectors} vectors.`);

  const strategies = ["lexical", "semantic", "hybrid"] as const;
  const results = Object.fromEntries(
    strategies.map((strategy) => [
      strategy,
      [] as {
        query: string;
        rank: number;
        mode: string;
        invalid: number;
        ms: number;
      }[],
    ]),
  );
  for (let index = 0; index < indexed.length; index++) {
    const { id, query } = indexed[index];
    for (let offset = 0; offset < strategies.length; offset++) {
      const strategy = strategies[(index + offset) % strategies.length];
      const start = performance.now();
      const { items, mode } = await retrieve(orgId, query, 4, undefined, undefined, strategy);
      results[strategy].push({
        query,
        mode,
        rank: items.findIndex((item) => item.documentId === id) + 1,
        invalid: items.filter((item) => item.documentId === foreign || item.documentId === obsolete)
          .length,
        ms: performance.now() - start,
      });
    }
  }
  const metrics = Object.fromEntries(
    strategies.map((strategy) => {
      const samples = results[strategy];
      const hits = samples.filter(({ rank }) => rank > 0).length;
      const times = samples.map(({ ms }) => ms).sort((a, b) => a - b);
      return [
        strategy,
        {
          recallAt4: hits / samples.length,
          precisionAt4: hits / (4 * samples.length),
          mrr: samples.reduce((sum, { rank }) => sum + (rank ? 1 / rank : 0), 0) / samples.length,
          p95Ms: times[Math.ceil(0.95 * times.length) - 1],
          invalid: samples.reduce((sum, { invalid }) => sum + invalid, 0),
          unavailable: samples.filter(
            ({ mode }) =>
              (strategy === "semantic" && mode !== "semantic") ||
              (strategy === "hybrid" && mode !== "hybrid semantic"),
          ).length,
        },
      ];
    }),
  );
  console.log(
    JSON.stringify(
      {
        cases: cases.length,
        model: env.LOCAL_EMBEDDING_MODEL,
        indexingMs,
        rssDeltaBytes: process.memoryUsage().rss - beforeMemory,
        metrics,
        results,
      },
      null,
      2,
    ),
  );
  if (Object.values(metrics).some(({ invalid, unavailable }) => invalid || unavailable))
    process.exitCode = 1;
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await closeRuntime();
}
