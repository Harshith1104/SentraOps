import { aiQueue, closeRuntime, queue } from "../apps/api/src/runtime.js";

try {
  const [operation = "inspect", jobId] = process.argv.slice(2);
  if (operation === "inspect") {
    const jobs = (
      await Promise.all([
        queue.getJobs(["failed"], 0, 24, false),
        aiQueue.getJobs(["failed"], 0, 24, false),
      ])
    ).flat();
    console.table(
      jobs.map((job) => ({
        id: job.id,
        kind: job.name,
        attempts: job.attemptsMade,
        failedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : undefined,
      })),
    );
  } else if (operation === "retry" && jobId) {
    const job = await queue.getJob(jobId);
    if (!job || (await job.getState()) !== "failed") throw new Error("Failed job not found.");
    if (!["telemetry", "detect", "notify", "tick", "report"].includes(job.name))
      throw new Error(
        "Retry terminal investigations and knowledge indexing through the workspace.",
      );
    await job.retry();
    console.log("Requeued " + job.name + " " + job.id);
  } else throw new Error("Usage: npm run jobs -- inspect | retry <job-id>");
} finally {
  await closeRuntime();
}
