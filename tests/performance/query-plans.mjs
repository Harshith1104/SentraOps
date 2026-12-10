import mongoose from "mongoose";

const target = new URL(
  process.env.PERF_MONGO_URL ?? "mongodb://127.0.0.1:27017/sentra_redesign_verify",
);
if (
  !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
  !/^\/sentra_(redesign|expansion)_/.test(target.pathname)
)
  throw new Error("Use an isolated loopback verification database.");

await mongoose.connect(target.href);
try {
  const db = mongoose.connection.db;
  const workspace = await db
    .collection("organizations")
    .findOne(
      { name: /^Performance fixture / },
      { projection: { _id: 1 }, sort: { createdAt: -1 } },
    );
  if (!workspace) throw new Error("Run the load fixture in this database first.");
  const orgId = workspace._id;
  const at = { $gte: new Date(Date.now() - 24 * 3600000), $lte: new Date() };
  const telemetry = db.collection("telemetries");
  const projection = { _id: 0, kind: 1, at: 1, durationMs: 1, statusCode: 1, cpu: 1, memoryMb: 1 };
  const service = await db
    .collection("services")
    .findOne({ orgId }, { projection: { _id: 1, appId: 1, environment: 1 } });
  if (!service) throw new Error("The benchmark workspace has no registered service.");
  const requestScope = {
    orgId,
    appId: service.appId,
    serviceId: service._id,
    environment: service.environment,
    kind: "request",
    statusCode: { $gte: 100, $lte: 599 },
    durationMs: { $gte: 0, $lte: 3_600_000 },
    at,
  };
  const paths = {
    dashboard: telemetry
      .find({ orgId, at, kind: { $in: ["request", "resource"] } }, { projection })
      .sort({ at: -1 })
      .limit(30001),
    serviceMetrics: telemetry
      .find(
        { orgId, serviceId: service._id, at, kind: { $in: ["request", "resource"] } },
        { projection },
      )
      .sort({ at: -1 })
      .limit(30001),
    logs: telemetry.find({ orgId, kind: "log", at }).sort({ at: -1 }).limit(35),
    trace: telemetry
      .find({ orgId, traceId: "00000000000000000000000000000000" })
      .sort({ at: -1 })
      .limit(35),
    replayRequests: telemetry
      .find(requestScope, { projection: { at: 1, statusCode: 1, durationMs: 1 } })
      .sort({ at: 1 })
      .limit(1201),
  };
  const evidence = {};
  for (const [label, cursor] of Object.entries(paths)) {
    const { queryPlanner, executionStats } = await cursor.explain("executionStats");
    function stages(node) {
      if (!node || typeof node !== "object") return [];
      const stage =
        typeof node.stage === "string"
          ? [node.indexName ? node.stage + " " + node.indexName : node.stage]
          : [];
      return stage.concat(Object.values(node).flatMap(stages));
    }
    evidence[label] = {
      stages: stages(queryPlanner.winningPlan),
      returned: executionStats.nReturned,
      examinedKeys: executionStats.totalKeysExamined,
      examinedDocuments: executionStats.totalDocsExamined,
      executionMs: executionStats.executionTimeMillis,
    };
  }
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  await mongoose.disconnect();
}
