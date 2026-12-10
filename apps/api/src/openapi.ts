import { z } from "zod";
import {
  telemetryBatch,
  ruleSchema,
  reportSchema,
  serviceInput,
  demoScenarioInput,
  investigationInput,
} from "../../../packages/shared/contracts.js";

const secured = [{ bearer: [] }];
const paths: Record<string, Record<string, unknown>> = {};
function route(
  method: string,
  path: string,
  summary: string,
  options: { auth?: boolean; accepted?: string; body?: string } = {},
) {
  const parameters = [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name,
    in: "path",
    required: true,
    schema:
      name === "jobId"
        ? { type: "string", pattern: "^[a-f0-9]{64}$" }
        : { type: "string", format: "uuid" },
  }));
  const success = options.accepted ?? "200";
  const operation = {
    summary,
    security: options.auth === false ? [] : secured,
    parameters,
    ...(options.body
      ? {
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/" + options.body } },
            },
          },
        }
      : {}),
    responses: {
      [success]: { description: "Success" },
      "400": { description: "Input validation failed" },
      "401": { description: "Authentication required" },
      "403": { description: "Insufficient access" },
      "404": { description: "Record unavailable" },
    },
  };
  (paths[path] ??= {})[method] = operation;
}
const org = "/orgs/{orgId}";
route("post", "/auth/register", "Register an account", {
  auth: false,
  accepted: "201",
  body: "Registration",
});
route("post", "/auth/login", "Sign in", { auth: false, body: "Login" });
route("post", "/auth/refresh", "Rotate the refresh cookie", { auth: false });
route("post", "/auth/logout", "Revoke the active session", { auth: false, accepted: "204" });
route("post", "/auth/password/request", "Request a password reset", {
  auth: false,
  accepted: "202",
});
route("post", "/auth/password/reset", "Reset password and revoke sessions", {
  auth: false,
  accepted: "204",
});
route("get", "/auth/github/availability", "Check whether GitHub sign-in is configured", {
  auth: false,
});
route("get", "/auth/github/start", "Start GitHub OAuth with PKCE", {
  auth: false,
  accepted: "302",
});
route("get", "/auth/me", "Read your profile");
route("patch", "/auth/me", "Update your profile");
route("get", "/orgs", "List your workspaces");
route("post", "/orgs", "Create a workspace", { accepted: "201" });
route("post", "/orgs/invitations/accept", "Accept an invitation");
route("post", "/demo/session", "Create an isolated demo workspace", {
  auth: false,
  accepted: "201",
});
route("post", "/demo/workspace", "Create or open a signed-in user's demo workspace", {
  accepted: "201",
});
route("post", "/ingest/telemetry", "Queue telemetry using a scoped ingestion key", {
  accepted: "202",
  body: "TelemetryBatch",
});
route(
  "post",
  "/ingest/otlp/v1/traces",
  "Queue OTLP/HTTP JSON spans using a scoped ingestion key",
  {},
);
route("post", "/webhooks/github/{appId}", "Accept a signed GitHub deployment or push", {
  auth: false,
  accepted: "204",
});
for (const [method, path, summary] of [
  ["get", "/applications", "List applications"],
  ["post", "/applications", "Register application and first key"],
  ["patch", "/applications/{appId}", "Update application"],
  ["get", "/applications/{appId}/keys", "List key metadata"],
  ["post", "/applications/{appId}/keys", "Create a scoped ingestion key"],
  ["delete", "/applications/{appId}/keys/{keyId}", "Revoke a scoped key"],
  [
    "put",
    "/applications/{appId}/github",
    "Connect a GitHub repository and rotate its webhook secret",
  ],
  ["get", "/services", "List registered services"],
  ["get", "/dashboard", "Read telemetry aggregates"],
  ["get", "/signal", "Read scoped service health, incident count, and telemetry freshness"],
  [
    "get",
    "/search",
    "Search authorized applications, services, incidents, and knowledge documents",
  ],
  ["get", "/logs", "Search paged telemetry logs"],
  ["get", "/logs/export", "Download matching telemetry as CSV"],
  ["get", "/incidents", "List incidents"],
  ["get", "/incidents/{incidentId}", "Read an incident and its timeline"],
  ["patch", "/incidents/{incidentId}", "Update lifecycle or assignment"],
  ["post", "/incidents/{incidentId}/comments", "Add an incident comment"],
  ["get", "/incidents/{incidentId}/postmortem", "Export a postmortem"],
  ["get", "/investigations", "List investigation runs"],
  ["get", "/investigation-evaluations", "Read scoped investigation outcomes"],
  ["get", "/evaluation-benchmarks", "Read bundled synthetic evaluation benchmarks"],
  ["get", "/reliability/objectives", "List service reliability objectives"],
  ["post", "/reliability/objectives", "Create a service reliability objective"],
  ["get", "/reliability/objectives/{objectiveId}", "Read rolling error budgets and burn episodes"],
  ["put", "/reliability/objectives/{objectiveId}", "Publish a new objective revision"],
  ["get", "/traces", "Search recorded service traces"],
  ["get", "/traces/{traceId}", "Reconstruct a scoped trace waterfall"],
  ["get", "/topology/impact", "Inspect declared dependency paths and observed trace relationships"],
  [
    "get",
    "/deployments/{deploymentId}/impact",
    "Compare scoped requests before and after a deployment",
  ],
  ["patch", "/investigations/{investigationId}", "Cancel or review an investigation"],
  ["get", "/incidents/{incidentId}/remediations", "Read scoped remediation history"],
  ["get", "/incidents/{incidentId}/replay", "Read recorded incident events for replay"],
  ["post", "/incidents/{incidentId}/remediations", "Propose a fixed simulated recovery action"],
  ["patch", "/remediations/{remediationId}", "Validate, approve, reject or cancel a recovery"],
  ["get", "/rules", "Read monitoring rules"],
  ["get", "/knowledge", "List, retrieve, or inspect knowledge documents"],
  ["post", "/knowledge", "Create and index a knowledge document"],
  ["put", "/knowledge/{documentId}", "Add a document version"],
  ["delete", "/knowledge/{documentId}", "Delete a document and chunks"],
  ["get", "/deployments", "List deployment events"],
  ["post", "/deployments", "Record a deployment"],
  ["get", "/assistant", "Read a private assistant thread"],
  ["get", "/assistant/threads", "List recent private assistant conversations"],
  ["post", "/assistant", "Ask a workspace question"],
  ["get", "/analytics", "Read incident analytics"],
  ["get", "/notifications", "List your notifications"],
  ["patch", "/notifications/{notificationId}", "Mark your notification as read"],
  ["patch", "/settings", "Update organization settings"],
  ["get", "/settings/members", "List workspace members"],
  ["post", "/settings/invitations", "Create an invitation"],
  ["patch", "/settings/members/{memberId}", "Change a member role"],
  ["delete", "/settings/members/{memberId}", "Remove a member"],
  ["get", "/settings/audit", "Read organization audit logs"],
  ["get", "/demo/runs/{jobId}", "Inspect a simulated telemetry job in the demo workspace"],
])
  route(method, org + path, summary);
route("post", org + "/incidents/{incidentId}/investigations", "Queue configured investigation", {
  accepted: "202",
  body: "InvestigationInput",
});
route("put", org + "/rules", "Configure a monitoring rule", { body: "MonitoringRule" });
route("post", org + "/services", "Register a service", { accepted: "201", body: "ServiceInput" });
route("patch", org + "/services/{serviceId}", "Update a service", { body: "ServiceUpdate" });
route("post", org + "/demo/scenario", "Emit simulated telemetry", {
  accepted: "202",
  body: "DemoScenarioInput",
});
export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "SentraOps API",
    version: "0.1.0",
    description: "Tenant-scoped observability and incident operations.",
  },
  servers: [{ url: "/api/v1" }],
  paths,
  components: {
    securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
    schemas: {
      TelemetryBatch: z.toJSONSchema(telemetryBatch),
      MonitoringRule: z.toJSONSchema(ruleSchema),
      InvestigationInput: z.toJSONSchema(investigationInput, { io: "input" }),
      InvestigationReport: z.toJSONSchema(reportSchema),
      ServiceInput: z.toJSONSchema(serviceInput, { io: "input" }),
      ServiceUpdate: z.toJSONSchema(serviceInput.omit({ appId: true }).partial(), { io: "input" }),
      DemoScenarioInput: z.toJSONSchema(demoScenarioInput),
      Registration: {
        type: "object",
        required: ["name", "email", "password"],
        properties: {
          name: { type: "string" },
          email: { type: "string", format: "email" },
          password: { type: "string", minLength: 12 },
        },
      },
      Login: {
        type: "object",
        required: ["email", "password"],
        properties: { email: { type: "string", format: "email" }, password: { type: "string" } },
      },
    },
  },
};
