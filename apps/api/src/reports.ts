import { enqueueWork } from "./durable-jobs.js";
import { Incidents, Investigations, Reports, Timeline, type IncidentRecord } from "./db.js";
import { broadcast, findOr404 } from "./runtime.js";

const safeMarkdown = (value: string) => value.replace(/[<>]/g, "").replace(/\r/g, "");
export async function assembleReport(incident: IncidentRecord) {
  const { _id: incidentId, orgId } = incident;
  const [timeline, investigation] = await Promise.all([
    Timeline.find({ orgId, incidentId }).sort({ createdAt: 1 }).limit(100).lean(),
    Investigations.findOne({ orgId, incidentId, state: "completed" })
      .sort({ createdAt: -1 })
      .lean(),
  ]);
  const markdown = [
    "# " + safeMarkdown(incident.title),
    "",
    "Service: " + safeMarkdown(incident.serviceName),
    "Environment: " + incident.environment,
    "Status: " + incident.status,
    "Detected: " + incident.detectedAt.toISOString(),
    "Resolved: " + (incident.resolvedAt?.toISOString() ?? "Pending"),
    "",
    "## Resolution",
    safeMarkdown(incident.resolution ?? "Pending engineer notes."),
    "",
    "## Timeline",
    ...timeline.map(
      (entry) =>
        "- " +
        entry.createdAt.toISOString() +
        " " +
        entry.action +
        " — " +
        safeMarkdown(entry.detail),
    ),
    "",
    "## Investigation",
    safeMarkdown(investigation?.report?.summary ?? "No completed investigation."),
    ...(investigation?.report?.hypotheses ?? []).map(
      (entry) =>
        "- " +
        safeMarkdown(entry.title) +
        " — " +
        safeMarkdown(entry.explanation) +
        " (" +
        entry.supporting.join(", ") +
        ")",
    ),
    "",
    "## Source records",
    ...(investigation?.evidence ?? []).map(
      (entry) => "- " + entry.id + " " + safeMarkdown(entry.title),
    ),
  ].join("\n");
  return { markdown, snapshot: { incident, timeline, investigation } };
}
export const enqueueReport = (orgId: string, incidentId: string) =>
  enqueueWork("report", { orgId, incidentId }, { jobId: "report-" + incidentId });
export async function generateReport(orgId: string, incidentId: string) {
  const incident = await findOr404(
    Incidents.findOne({ orgId, _id: incidentId, status: "resolved" }).lean(),
  );
  if (incident.reportState === "ready") return;
  const record = await assembleReport(incident);
  await Reports.updateOne({ orgId, incidentId }, { $setOnInsert: record }, { upsert: true });
  await Incidents.updateOne(
    { _id: incidentId, orgId, status: "resolved" },
    { $set: { reportState: "ready" } },
  );
  await broadcast(orgId, "incidents");
}
