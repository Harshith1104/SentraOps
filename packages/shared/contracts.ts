import { z } from "zod";
import { traceIdentifier, traceSpan } from "./traces.js";

export const roles = ["viewer", "engineer", "admin", "owner"] as const;
export const roleSchema = z.enum(roles);
export type Role = z.infer<typeof roleSchema>;
export const can = (actual: Role, required: Role) =>
  roles.indexOf(actual) >= roles.indexOf(required);
export const id = z.uuid();
export const name = z.string().trim().min(2).max(80);
export const email = z
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());
export const password = z
  .string()
  .min(12)
  .refine((value) => new TextEncoder().encode(value).length <= 72, "Use at most 72 UTF-8 bytes.");
export const environments = ["production", "staging", "development"] as const;
export const environment = z.enum(environments);
export const workspaceSearchQuery = z.object({ q: z.string().trim().min(2).max(80) }).strict();
export const serviceInput = z
  .object({
    appId: id,
    name,
    description: z.string().trim().max(600).default(""),
    environment,
    type: z.enum(["api", "worker", "database", "frontend", "dependency"]),
    version: z.string().trim().max(100).default(""),
    dependencyIds: z.array(id).max(20).optional(),
  })
  .strict();
export const levels = ["DEBUG", "INFO", "WARN", "ERROR", "FATAL"] as const;
export const severity = z.enum(["critical", "high", "medium", "low"]);
export const status = z.enum(["open", "acknowledged", "investigating", "mitigated", "resolved"]);
export type IncidentStatus = z.infer<typeof status>;
export const transitions: Record<IncidentStatus, IncidentStatus[]> = {
  open: ["acknowledged", "investigating", "mitigated", "resolved"],
  acknowledged: ["investigating", "mitigated", "resolved"],
  investigating: ["mitigated", "resolved"],
  mitigated: ["investigating", "resolved"],
  resolved: [],
};
export const ruleKinds = [
  "error_rate",
  "latency",
  "unavailable",
  "heartbeat",
  "exceptions",
  "database",
  "volume",
] as const;
export const ruleSchema = z
  .object({
    kind: z.enum(ruleKinds),
    threshold: z.number().min(0).max(1_000_000),
    minSamples: z.number().int().min(1).max(10000),
    windowSeconds: z.number().int().min(30).max(3600),
    cooldownSeconds: z.number().int().min(0).max(86400),
    severity,
    enabled: z.boolean(),
    adaptive: z
      .object({ sensitivity: z.number().min(2).max(8) })
      .strict()
      .optional(),
  })
  .strict()
  .refine((rule) => !rule.adaptive || rule.kind === "latency", {
    path: ["adaptive"],
    message: "Adaptive baselines apply to request latency.",
  });
export type Rule = z.infer<typeof ruleSchema>;

export const telemetry = z
  .object({
    eventId: id,
    serviceId: id,
    timestamp: z.iso.datetime({ offset: true }),
    kind: z.enum(["request", "log", "heartbeat", "resource", "trace"]),
    level: z.enum(levels).optional(),
    message: z.string().max(2000).optional(),
    traceId: z
      .string()
      .regex(/^[a-f0-9]{32}$/i)
      .optional(),
    span: traceSpan.optional(),
    durationMs: z.number().min(0).max(3_600_000).optional(),
    statusCode: z.number().int().min(100).max(599).optional(),
    cpu: z.number().min(0).max(100).optional(),
    memoryMb: z.number().min(0).max(1e9).optional(),
    attributes: z
      .record(z.string().max(64), z.union([z.string().max(500), z.number(), z.boolean(), z.null()]))
      .optional(),
  })
  .strict()
  .superRefine((event, ctx) => {
    if (
      event.kind === "request" &&
      (event.statusCode === undefined || event.durationMs === undefined)
    )
      ctx.addIssue({ code: "custom", message: "Requests require statusCode and durationMs." });
    if (event.kind === "log" && (!event.level || !event.message))
      ctx.addIssue({ code: "custom", message: "Logs require a level and message." });
    if (event.kind === "trace" && !event.traceId)
      ctx.addIssue({ code: "custom", message: "Traces require a traceId." });
    if (event.span) {
      const duration = Date.parse(event.span.endTimestamp) - Date.parse(event.timestamp);
      if (
        event.kind !== "trace" ||
        !traceIdentifier.safeParse(event.traceId).success ||
        event.span.spanId === event.span.parentSpanId ||
        duration < 0 ||
        duration > 3_600_000 ||
        (event.durationMs !== undefined && Math.abs(duration - event.durationMs) > 1)
      )
        ctx.addIssue({
          code: "custom",
          path: ["span"],
          message: "Invalid span identity, parent or timing.",
        });
    }
    if (event.kind === "resource" && event.cpu === undefined && event.memoryMb === undefined)
      ctx.addIssue({ code: "custom", message: "Resource samples require CPU or memory." });
    if (event.attributes && Object.keys(event.attributes).length > 24)
      ctx.addIssue({ code: "custom", message: "Use at most 24 attributes." });
  });
export const telemetryBatch = z.object({ events: z.array(telemetry).min(1).max(500) }).strict();
export type TelemetryEvent = z.infer<typeof telemetry>;

export const scenario = z.enum([
  "latency",
  "payment_failure",
  "database_timeout",
  "exceptions",
  "downtime",
  "traffic_spike",
  "recovery",
]);
export type Scenario = z.infer<typeof scenario>;
export const demoScenarioInput = z.object({ scenario, serviceId: id.optional() }).strict();
export interface DemoAvailability {
  enabled: boolean;
  dedicated: boolean;
}
export interface DemoScenarioReceipt {
  jobId: string;
  serviceId: string;
  scenario: Scenario;
}
export interface DemoRunStatus {
  state: "queued" | "processing" | "stored" | "failed";
  queuedAt: string;
  observedAt?: string;
}
export const evidenceType = z.enum([
  "incident",
  "log",
  "metric",
  "deployment",
  "service",
  "runbook",
  "trace",
]);
export const evidenceSchema = z.object({
  id: z.string().max(120),
  type: evidenceType,
  title: z.string().max(250),
  content: z.string().max(2500),
  href: z.string().startsWith("/").max(300),
  service: z.string().max(120).optional(),
});
export type Evidence = z.infer<typeof evidenceSchema>;
export const investigationConfiguration = z.enum(["standalone", "rag", "agentic", "hybrid"]);
export const investigationInput = z
  .object({ configuration: investigationConfiguration.default("agentic") })
  .strict();
export const investigationVerification = z.object({
  method: z.enum(["citation-scope", "exact-excerpt"]),
  rejectedHypotheses: z.number().int().min(0),
  suppliedEvidence: z.number().int().min(0).max(36),
});
export interface InvestigationEvaluationSummary {
  configuration: string;
  mode: string;
  model: string | null;
  total: number;
  completed: number;
  failed: number;
  abstained: number;
  excerptChecked: number;
  rejectedHypotheses: number;
  averageMs: number | null;
  averageQueueMs: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  retries: number | null;
  providerFailures: number;
  providerTimeouts: number;
}
export const evaluationBenchmarkSchema = z.object({
  id: z.string().max(100),
  date: z.iso.date(),
  dataset: z.string().max(140),
  configuration: z.string().max(60),
  provider: z.string().max(60),
  model: z.string().max(100).nullable(),
  status: z.enum(["historical", "preliminary", "complete", "incomplete"]),
  attempted: z.number().int().nonnegative(),
  cases: z.number().int().positive(),
  passed: z.number().int().nonnegative().nullable(),
  answered: z.number().int().nonnegative().nullable(),
  abstained: z.number().int().nonnegative().nullable(),
  validCitations: z.number().int().nonnegative().nullable(),
  failed: z.number().int().nonnegative().nullable(),
  p95Ms: z.number().nonnegative().nullable(),
  recallAt4: z.number().min(0).max(1).nullable(),
  mrr: z.number().min(0).max(1).nullable(),
  diagnosticBreakdown: z
    .object({
      mechanismsMatched: z.number().int().nonnegative(),
      mechanismsExpected: z.number().int().nonnegative(),
      multiFaultComplete: z.number().int().nonnegative(),
      multiFaultCases: z.number().int().nonnegative(),
      multiFaultPartial: z.number().int().nonnegative(),
      incorrectAbstentions: z.number().int().nonnegative(),
    })
    .optional(),
});
export type EvaluationBenchmark = z.infer<typeof evaluationBenchmarkSchema>;
export const reportSchema = z.object({
  summary: z.string().max(2500),
  affectedComponents: z.array(z.string().max(150)).max(15),
  hypotheses: z
    .array(
      z.object({
        title: z.string().max(300),
        explanation: z.string().max(2000),
        supporting: z.array(z.string()).max(20),
        contradictory: z.array(z.string()).max(20),
        supportQuotes: z.record(z.string().max(120), z.string().min(12).max(300)).optional(),
      }),
    )
    .max(5),
  missingInformation: z.array(z.string().max(500)).max(10),
  recommendedActions: z.array(z.string().max(650)).max(10),
  limitations: z.array(z.string().max(500)).max(10),
  risks: z.array(z.string().max(500)).max(10),
  runbooks: z.array(z.string()).max(10),
  status: z.enum(["investigated", "insufficient_evidence"]),
});
export type InvestigationReport = z.infer<typeof reportSchema>;

export interface OrgSummary {
  _id: string;
  name: string;
  role: Role;
  demo: boolean;
  retentionDays: number;
}
export interface UserProfile {
  _id: string;
  name: string;
  email: string;
  notifications: boolean;
}
export interface AuthPayload {
  user: UserProfile;
  accessToken: string;
}
export interface Application {
  _id: string;
  name: string;
  description: string;
  demo: boolean;
  repository?: string;
}
export interface Service {
  _id: string;
  appId: string;
  name: string;
  description: string;
  environment: z.infer<typeof environment>;
  type: string;
  health: string;
  lastHeartbeat?: string;
  version: string;
  createdAt: string;
  dependencyIds?: string[];
}
export interface WorkspaceSearchResult {
  id: string;
  label: string;
  detail?: string;
  kind: "application" | "service" | "incident" | "runbook";
}
export interface WorkspaceSignal {
  health: Record<string, number>;
  active: number;
  critical: number;
  lastObservedAt: string | null;
  checkedAt: string;
}
export interface Incident {
  _id: string;
  appId: string;
  serviceId: string;
  serviceName: string;
  environment: string;
  title: string;
  description: string;
  kind: Rule["kind"];
  severity: z.infer<typeof severity>;
  status: IncidentStatus;
  assigneeId?: string;
  detectedAt: string;
  acknowledgedAt?: string;
  recoveredAt?: string;
  resolvedAt?: string;
  resolution?: string;
  reportState?: "pending" | "ready" | "failed";
}
export interface LogEvent extends Omit<TelemetryEvent, "timestamp"> {
  _id: string;
  appId: string;
  environment: string;
  at: string;
  serviceName?: string;
}
export interface Deployment {
  _id: string;
  appId: string;
  serviceId?: string;
  repository?: string;
  version: string;
  environment: string;
  commit: string;
  message: string;
  at: string;
  files: string[];
  source: string;
}
export interface ToolActivity {
  tool: string;
  count: number;
  durationMs: number;
}
export interface Investigation {
  configuration?: z.infer<typeof investigationConfiguration>;
  model?: string;
  verification?: z.infer<typeof investigationVerification>;
  _id: string;
  incidentId: string;
  state: "queued" | "running" | "completed" | "failed" | "cancelled";
  mode?: string;
  evidence?: Evidence[];
  tools?: ToolActivity[];
  report?: InvestigationReport;
  approval?: "approved" | "rejected";
  elapsedMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  createdAt: string;
}
export interface KnowledgeDocument {
  _id: string;
  title: string;
  kind: string;
  version: number;
  state: string;
  tags: string[];
  updatedAt: string;
  text?: string;
}
export interface TimelineEvent {
  _id: string;
  action: string;
  detail: string;
  actorId?: string;
  createdAt: string;
}
export const auditQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(500).default(1),
    actorId: id.optional(),
    targetId: id.optional(),
  })
  .strict();
export interface AuditEvent extends TimelineEvent {
  targetId?: string;
}
export interface Notification {
  _id: string;
  title: string;
  incidentId?: string;
  read: boolean;
  createdAt: string;
}
export interface MetricPoint {
  at: string;
  requests: number;
  errorRate: number | null;
  avgLatency: number | null;
  availability: number | null;
  p95?: number | null;
  p99?: number | null;
  cpu?: number | null;
  memoryMb?: number | null;
}
export interface DashboardData {
  totals: {
    services: number;
    applications: number;
    active: number;
    critical: number;
    requests: number;
    errorRate: number | null;
    avgLatency: number | null;
    p95: number | null;
    p99: number | null;
    availability: number | null;
    cpu: number | null;
    memoryMb: number | null;
  };
  points: MetricPoint[];
  health: Record<string, number>;
  services: Service[];
  incidents: Incident[];
  incidentSeverity: Record<z.infer<typeof severity>, number>;
  investigations: (Pick<Investigation, "_id" | "state" | "mode" | "createdAt"> & {
    title: string;
    serviceName: string;
  })[];
  deployments: Deployment[];
  sampleSize: number;
  sampled: boolean;
}
export const registerSchema = z.object({ name, email, password }).strict();
export const loginSchema = z.object({ email, password: z.string().min(1).max(100) }).strict();
