import mongoose, { Schema, type SchemaDefinition, type IndexDefinition } from "mongoose";
import { randomUUID } from "node:crypto";
import { env } from "../../../packages/config/env.js";
import type {
  Role,
  Rule,
  IncidentStatus,
  Evidence,
  InvestigationReport,
  ToolActivity,
} from "../../../packages/shared/contracts.js";
import type { ObjectiveSettings } from "../../../packages/shared/reliability.js";
import type { TraceSpan } from "../../../packages/shared/traces.js";
import type { RemediationState } from "../../../packages/shared/remediation.js";

type RecordBase = { _id: string; createdAt: Date; updatedAt: Date };
type Tenant = RecordBase & { orgId: string };
type Index = [IndexDefinition, mongoose.IndexOptions?];
function model<T extends RecordBase>(
  name: string,
  fields: SchemaDefinition,
  indexes: Index[] = [],
) {
  const schema = new Schema<T>(
    {
      _id: { type: String, default: (): string => randomUUID() },
      ...fields,
    } as unknown as SchemaDefinition<T>,
    { timestamps: true, versionKey: false, strict: "throw", strictQuery: "throw" },
  );
  for (const [keys, options] of indexes) schema.index(keys, options);
  return mongoose.model<T>(name, schema);
}
const mixed = Schema.Types.Mixed;
const required = { type: String, required: true };
const org = { orgId: required };
const expiry: Index = [{ expiresAt: 1 }, { expireAfterSeconds: 0 }];
const recent: Index = [{ orgId: 1, createdAt: -1 }];

export const DurableJobs = model<
  Tenant & {
    namespace: string;
    queue: "operations" | "ai";
    kind: string;
    payload?: Record<string, unknown>;
    state: "queued" | "running" | "stored" | "failed";
    attempts: number;
    maxAttempts: number;
    retryMs: number;
    priority?: number;
    readyAt: Date;
    dispatchAt: Date;
    leaseUntil?: Date;
    expiresAt?: Date;
    observedAt?: string;
  }
>(
  "DurableJob",
  {
    orgId: required,
    namespace: required,
    queue: required,
    kind: required,
    payload: mixed,
    state: required,
    attempts: Number,
    maxAttempts: Number,
    retryMs: Number,
    priority: Number,
    readyAt: Date,
    dispatchAt: Date,
    leaseUntil: Date,
    expiresAt: Date,
    observedAt: String,
  },
  [[{ orgId: 1, namespace: 1, state: 1, dispatchAt: 1 }], expiry],
);

export const Users = model<
  RecordBase & {
    name: string;
    email: string;
    passwordHash: string;
    notifications: boolean;
    githubId?: string;
    publicDemoExpiresAt?: Date;
  }
>(
  "User",
  {
    name: required,
    email: required,
    passwordHash: required,
    notifications: { type: Boolean, default: true },
    githubId: String,
    publicDemoExpiresAt: Date,
  },
  [
    [{ email: 1 }, { unique: true }],
    [{ githubId: 1 }, { unique: true, sparse: true }],
    [{ publicDemoExpiresAt: 1 }, { sparse: true }],
  ],
);
export const Orgs = model<
  RecordBase & {
    name: string;
    ownerId: string;
    demo: boolean;
    retentionDays: number;
    publicDemoExpiresAt?: Date;
  }
>(
  "Organization",
  {
    name: required,
    ownerId: required,
    demo: { type: Boolean, default: false },
    retentionDays: { type: Number, default: 30 },
    publicDemoExpiresAt: Date,
  },
  [
    [{ ownerId: 1 }, { unique: true, partialFilterExpression: { demo: true } }],
    [{ demo: 1, publicDemoExpiresAt: 1 }],
  ],
);
export const Members = model<Tenant & { userId: string; role: Role }>(
  "Membership",
  { ...org, userId: required, role: required },
  [[{ orgId: 1, userId: 1 }, { unique: true }], [{ userId: 1 }]],
);
export const Sessions = model<RecordBase & { userId: string; hash: string; expiresAt: Date }>(
  "Session",
  { userId: required, hash: required, expiresAt: Date },
  [[{ hash: 1 }, { unique: true }], [{ userId: 1 }], expiry],
);
export const Resets = model<RecordBase & { userId: string; hash: string; expiresAt: Date }>(
  "PasswordReset",
  { userId: required, hash: required, expiresAt: Date },
  [[{ hash: 1 }, { unique: true }], expiry],
);
export const Invites = model<Tenant & { email: string; role: Role; hash: string; expiresAt: Date }>(
  "Invitation",
  { ...org, email: required, role: required, hash: required, expiresAt: Date },
  [[{ hash: 1 }, { unique: true }], recent, expiry],
);
export const Apps = model<
  Tenant & {
    name: string;
    description: string;
    demo: boolean;
    repository?: string;
    githubSecret?: string;
  }
>(
  "Application",
  {
    ...org,
    name: required,
    description: String,
    demo: { type: Boolean, default: false },
    repository: String,
    githubSecret: { type: String, select: false },
  },
  [[{ orgId: 1, name: 1 }, { unique: true }]],
);
export const Services = model<
  Tenant & {
    appId: string;
    name: string;
    description: string;
    environment: string;
    type: string;
    health: string;
    version: string;
    lastHeartbeat?: Date;
    dependencyIds?: string[];
  }
>(
  "Service",
  {
    ...org,
    appId: required,
    name: required,
    description: String,
    environment: required,
    type: required,
    health: { type: String, default: "unknown" },
    version: String,
    lastHeartbeat: Date,
    dependencyIds: { type: [String], default: undefined },
  },
  [
    [{ orgId: 1, appId: 1, environment: 1, name: 1 }, { unique: true }],
    [{ orgId: 1, health: 1 }],
    [{ orgId: 1, environment: 1, _id: 1 }],
  ],
);
export const Keys = model<
  Tenant & { appId: string; name: string; prefix: string; hash: string; revokedAt?: Date }
>(
  "IngestionKey",
  { ...org, appId: required, name: required, prefix: required, hash: required, revokedAt: Date },
  [[{ hash: 1 }, { unique: true }], [{ orgId: 1, appId: 1 }]],
);
export type Observation = Tenant & {
  appId: string;
  serviceId: string;
  environment: string;
  eventId: string;
  kind: string;
  level?: string;
  message?: string;
  traceId?: string;
  span?: TraceSpan;
  durationMs?: number;
  statusCode?: number;
  cpu?: number;
  memoryMb?: number;
  attributes?: Record<string, string | number | boolean | null>;
  at: Date;
  expiresAt: Date;
};
export const Telemetry = model<Observation>(
  "Telemetry",
  {
    ...org,
    appId: required,
    serviceId: required,
    environment: required,
    eventId: required,
    kind: required,
    level: String,
    message: String,
    traceId: String,
    span: mixed,
    durationMs: Number,
    statusCode: Number,
    cpu: Number,
    memoryMb: Number,
    attributes: mixed,
    at: Date,
    expiresAt: Date,
  },
  [
    [{ orgId: 1, appId: 1, eventId: 1 }, { unique: true }],
    [{ orgId: 1, kind: 1, at: -1 }],
    [{ orgId: 1, serviceId: 1, kind: 1, at: -1 }],
    [{ orgId: 1, traceId: 1, at: -1 }],
    [{ orgId: 1, appId: 1, at: -1 }],
    expiry,
  ],
);
export const Rules = model<Tenant & Rule>(
  "MonitoringRule",
  {
    ...org,
    kind: required,
    threshold: Number,
    minSamples: Number,
    windowSeconds: Number,
    cooldownSeconds: Number,
    severity: required,
    enabled: Boolean,
    adaptive: { type: mixed },
  },
  [[{ orgId: 1, kind: 1 }, { unique: true }]],
);
export type ObjectiveRecord = Tenant &
  ObjectiveSettings & {
    appId: string;
    serviceId: string;
    serviceName: string;
    environment: string;
    revision: number;
    effectiveAt: Date;
  };
export const Objectives = model<ObjectiveRecord>(
  "ReliabilityObjective",
  {
    ...org,
    appId: required,
    serviceId: required,
    serviceName: required,
    environment: required,
    name: required,
    indicator: required,
    latencyMs: Number,
    targetPercent: Number,
    windowHours: Number,
    minSamples: Number,
    alertsEnabled: Boolean,
    revision: Number,
    effectiveAt: Date,
  },
  [[{ orgId: 1, serviceId: 1, name: 1 }, { unique: true }], [{ orgId: 1, alertsEnabled: 1 }]],
);
export type EpisodeRecord = Tenant & {
  objectiveId: string;
  revision: number;
  active: boolean;
  openedAt: Date;
  closedAt?: Date;
  lastEvaluatedAt: Date;
  shortMinutes: number;
  longMinutes: number;
  shortBurn: number;
  longBurn: number;
  incidentId?: string;
  delivered?: boolean;
};
export const ReliabilityEpisodes = model<EpisodeRecord>(
  "ReliabilityEpisode",
  {
    ...org,
    objectiveId: required,
    revision: Number,
    active: Boolean,
    openedAt: Date,
    closedAt: Date,
    lastEvaluatedAt: Date,
    shortMinutes: Number,
    longMinutes: Number,
    shortBurn: Number,
    longBurn: Number,
    incidentId: String,
    delivered: Boolean,
  },
  [
    [
      { orgId: 1, objectiveId: 1, active: 1 },
      { unique: true, partialFilterExpression: { active: true } },
    ],
    [{ orgId: 1, objectiveId: 1, openedAt: -1 }],
  ],
);
export type IncidentRecord = Tenant & {
  appId: string;
  serviceId: string;
  serviceName: string;
  environment: string;
  title: string;
  description: string;
  kind: Rule["kind"];
  severity: Rule["severity"];
  status: IncidentStatus;
  active: boolean;
  assigneeId?: string;
  detectedAt: Date;
  acknowledgedAt?: Date;
  recoveredAt?: Date;
  resolvedAt?: Date;
  resolution?: string;
  sample?: Record<string, number>;
  reportState?: "pending" | "ready" | "failed";
};
export const Incidents = model<IncidentRecord>(
  "Incident",
  {
    ...org,
    appId: required,
    serviceId: required,
    serviceName: required,
    environment: required,
    title: required,
    description: String,
    kind: required,
    severity: required,
    status: required,
    active: Boolean,
    assigneeId: String,
    detectedAt: Date,
    acknowledgedAt: Date,
    recoveredAt: Date,
    resolvedAt: Date,
    resolution: String,
    sample: mixed,
    reportState: String,
  },
  [
    [
      { orgId: 1, serviceId: 1, kind: 1 },
      { unique: true, partialFilterExpression: { active: true } },
    ],
    [{ orgId: 1, detectedAt: -1 }],
    [{ orgId: 1, status: 1, detectedAt: -1 }],
    [{ orgId: 1, reportState: 1, resolvedAt: -1 }],
  ],
);
export const Reports = model<Tenant & { incidentId: string; markdown: string; snapshot: unknown }>(
  "IncidentReport",
  { ...org, incidentId: required, markdown: required, snapshot: mixed },
  [[{ orgId: 1, incidentId: 1 }, { unique: true }]],
);
export type RemediationRecord = Tenant & {
  incidentId: string;
  investigationId: string;
  appId: string;
  serviceId: string;
  serviceName: string;
  environment: string;
  action: "restore_simulated_service";
  parameters: { healthyRequests: number };
  state: RemediationState;
  active: boolean;
  occupied: boolean;
  binding: string;
  requestId: string;
  expiresAt: Date;
  proposedBy: string;
  approvedBy?: string;
  evidence: Evidence[];
  expectedEffect: string;
  risk: string;
  history: Array<{ state: RemediationState; at: Date; actorId?: string; detail?: string }>;
  startedAt?: Date;
  telemetryJobId?: string;
  verification?: { healthyRequests: number; serviceHealth: string; signalRecovered: boolean };
};
export const Remediations = model<RemediationRecord>(
  "Remediation",
  {
    ...org,
    incidentId: required,
    investigationId: required,
    appId: required,
    serviceId: required,
    serviceName: required,
    environment: required,
    action: required,
    parameters: mixed,
    state: required,
    active: Boolean,
    occupied: Boolean,
    binding: required,
    requestId: required,
    expiresAt: Date,
    proposedBy: required,
    approvedBy: String,
    evidence: [mixed],
    expectedEffect: required,
    risk: required,
    history: [mixed],
    startedAt: Date,
    telemetryJobId: String,
    verification: mixed,
  },
  [
    [{ orgId: 1, requestId: 1 }, { unique: true }],
    [
      { orgId: 1, incidentId: 1, occupied: 1 },
      { unique: true, partialFilterExpression: { occupied: true } },
    ],
    [{ orgId: 1, incidentId: 1, createdAt: -1 }],
    [{ orgId: 1, active: 1, createdAt: 1 }],
  ],
);
export const Timeline = model<
  Tenant & {
    incidentId: string;
    action: string;
    detail: string;
    actorId?: string;
    status?: IncidentStatus;
  }
>(
  "IncidentTimeline",
  {
    ...org,
    incidentId: required,
    action: required,
    detail: String,
    actorId: String,
    status: String,
  },
  [[{ orgId: 1, incidentId: 1, createdAt: 1, _id: 1 }]],
);
export const Investigations = model<
  Tenant & {
    incidentId: string;
    requestedBy: string;
    configuration?: "standalone" | "rag" | "agentic" | "hybrid";
    model?: string;
    verification?: {
      method: "citation-scope" | "exact-excerpt";
      rejectedHypotheses: number;
      suppliedEvidence: number;
    };
    state: string;
    startedAt?: Date;
    finishedAt?: Date;
    attempts?: number;
    failure?: "provider_http" | "provider_timeout" | "configuration" | "invalid_output" | "other";
    mode?: string;
    evidence?: Evidence[];
    tools?: ToolActivity[];
    report?: InvestigationReport;
    approval?: string;
    elapsedMs?: number;
    inputTokens?: number;
    outputTokens?: number;
  }
>(
  "Investigation",
  {
    ...org,
    incidentId: required,
    requestedBy: required,
    configuration: String,
    model: String,
    verification: mixed,
    state: required,
    startedAt: Date,
    finishedAt: Date,
    attempts: Number,
    failure: String,
    mode: String,
    evidence: [mixed],
    tools: [mixed],
    report: mixed,
    approval: String,
    elapsedMs: Number,
    inputTokens: Number,
    outputTokens: Number,
  },
  [
    [{ orgId: 1, incidentId: 1, createdAt: -1 }],
    [
      { orgId: 1, incidentId: 1 },
      { unique: true, partialFilterExpression: { state: { $in: ["queued", "running"] } } },
    ],
    recent,
  ],
);
export const Documents = model<
  Tenant & {
    title: string;
    kind: string;
    version: number;
    state: string;
    tags: string[];
    text: string;
  }
>(
  "KnowledgeDocument",
  {
    ...org,
    title: required,
    kind: required,
    version: Number,
    state: required,
    tags: [String],
    text: String,
  },
  [recent],
);
export const Versions = model<
  Tenant & { documentId: string; version: number; title: string; text: string; tags: string[] }
>(
  "KnowledgeVersion",
  { ...org, documentId: required, version: Number, title: required, text: String, tags: [String] },
  [[{ orgId: 1, documentId: 1, version: -1 }, { unique: true }]],
);
export const Chunks = model<
  Tenant & {
    documentId: string;
    version: number;
    ordinal: number;
    title: string;
    text: string;
    tags: string[];
    embedding?: number[];
    localEmbedding?: number[];
    localEmbeddingModel?: string;
  }
>(
  "KnowledgeChunk",
  {
    ...org,
    documentId: required,
    version: Number,
    ordinal: Number,
    title: required,
    text: String,
    tags: [String],
    embedding: [Number],
    localEmbedding: { type: [Number], default: undefined, select: false },
    localEmbeddingModel: String,
  },
  [
    [{ orgId: 1, title: "text", text: "text" }, { weights: { title: 4, text: 1 } }],
    [{ orgId: 1, documentId: 1, version: 1, ordinal: 1 }, { unique: true }],
    [
      { orgId: 1, localEmbeddingModel: 1, createdAt: -1 },
      { partialFilterExpression: { localEmbeddingModel: { $exists: true } } },
    ],
  ],
);
export const Deployments = model<
  Tenant & {
    appId: string;
    serviceId?: string;
    version: string;
    environment: string;
    commit: string;
    message: string;
    at: Date;
    files: string[];
    source: string;
    delivery?: string;
    fingerprint?: string;
    repository?: string;
    eventKey?: string;
  }
>(
  "Deployment",
  {
    ...org,
    appId: required,
    serviceId: String,
    version: required,
    environment: required,
    commit: String,
    message: String,
    at: Date,
    files: [String],
    source: required,
    delivery: String,
    fingerprint: String,
    repository: String,
    eventKey: String,
  },
  [
    [{ orgId: 1, at: -1 }],
    [{ orgId: 1, appId: 1, environment: 1, at: -1 }],
    [
      { orgId: 1, appId: 1, eventKey: 1 },
      { unique: true, partialFilterExpression: { eventKey: { $type: "string" } } },
    ],
    [
      { orgId: 1, appId: 1, delivery: 1 },
      { unique: true, partialFilterExpression: { delivery: { $type: "string" } } },
    ],
    [
      { orgId: 1, appId: 1, fingerprint: 1 },
      { unique: true, partialFilterExpression: { fingerprint: { $type: "string" } } },
    ],
  ],
);
export const Notifications = model<
  Tenant & { userId: string; title: string; incidentId?: string; read: boolean; dedupe: string }
>(
  "Notification",
  {
    ...org,
    userId: required,
    title: required,
    incidentId: String,
    read: { type: Boolean, default: false },
    dedupe: required,
  },
  [
    [{ orgId: 1, userId: 1, createdAt: -1 }],
    [{ orgId: 1, userId: 1, dedupe: 1 }, { unique: true }],
  ],
);
export const Audit = model<
  Tenant & { actorId?: string; action: string; detail: string; targetId?: string }
>("Audit", { ...org, actorId: String, action: required, detail: String, targetId: String }, [
  recent,
  [{ orgId: 1, targetId: 1, createdAt: 1, _id: 1 }],
]);
export const Messages = model<
  Tenant & {
    userId: string;
    threadId: string;
    role: string;
    text: string;
    evidence: Evidence[];
    mode?: string;
  }
>(
  "AssistantMessage",
  {
    ...org,
    userId: required,
    threadId: required,
    role: required,
    text: String,
    evidence: [mixed],
    mode: String,
  },
  [
    [{ orgId: 1, userId: 1, threadId: 1, createdAt: -1 }],
    [{ orgId: 1, userId: 1, role: 1, createdAt: -1 }],
  ],
);
export async function connectDb() {
  await mongoose.connect(env.MONGO_URL, {
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: env.MONGO_MAX_POOL_SIZE,
    autoIndex: true,
  });
  await Promise.all(Object.values(mongoose.models).map((entry) => entry.init()));
}
export const disconnectDb = () => mongoose.disconnect();
