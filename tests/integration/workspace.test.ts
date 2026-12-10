import { createHmac, randomUUID } from "node:crypto";
import request from "supertest";
import { io, type Socket } from "socket.io-client";
import { beforeAll, describe, expect, test } from "vitest";
import type { Evidence, Investigation, TelemetryEvent } from "../../packages/shared/contracts.js";

const base = process.env.TEST_API_URL ?? "http://127.0.0.1:4000";
const client = request(base);
const url = "/api/v1";
const ownerEmail = "owner-" + randomUUID() + "@example.test";
const viewerEmail = "viewer-" + randomUUID() + "@example.test";
const password = "Test fixture passphrase 847!";
let token = "";
let viewer = "";
let ownerId = "";
let orgId = "";
let foreignOrg = "";
let appId = "";
let serviceId = "";
let key = "";
let incidentId = "";
const traceId = "59a8ff12b28921b5b7659d1450378c99";
const org = (path: string) => url + "/orgs/" + orgId + path;
const auth = (value = token) => ({ Authorization: "Bearer " + value });
async function until<T>(callback: () => Promise<T | undefined>, duration = 12000): Promise<T> {
  const deadline = Date.now() + duration;
  while (Date.now() < deadline) {
    const result = await callback();
    if (result !== undefined) return result;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Worker result did not arrive before the deadline");
}
describe("workspace contract with live MongoDB, Redis, worker, and AI", () => {
  beforeAll(async () => {
    await client.get("/ready").expect(200);
    const spec = await client.get(url + "/openapi.json").expect(200);
    expect(spec.body.openapi).toBe("3.1.0");
    expect(spec.body.paths["/ingest/telemetry"].post.requestBody).toBeDefined();
    const registration = await client
      .post(url + "/auth/register")
      .send({ name: "Fixture Owner", email: ownerEmail, password })
      .expect(201);
    const cookie = registration.headers["set-cookie"][0];
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(registration.body.user.passwordHash).toBeUndefined();
    ownerId = registration.body.user._id;
    const rotated = await client
      .post(url + "/auth/refresh")
      .set("Cookie", cookie.split(";")[0])
      .expect(200);
    await client
      .post(url + "/auth/refresh")
      .set("Cookie", cookie.split(";")[0])
      .expect(401);
    token = rotated.body.accessToken;
    await client
      .post(url + "/auth/login")
      .send({ email: ownerEmail, password })
      .expect(200);
    await client
      .post(url + "/auth/login")
      .send({ email: ownerEmail, password: "incorrect password" })
      .expect(401);
    const user = await client
      .post(url + "/auth/register")
      .send({ name: "Fixture Viewer", email: viewerEmail, password })
      .expect(201);
    viewer = user.body.accessToken;
    orgId = (
      await client
        .post(url + "/orgs")
        .set(auth())
        .send({ name: "Fixture Operations" })
        .expect(201)
    ).body._id;
    foreignOrg = (
      await client
        .post(url + "/orgs")
        .set(auth(viewer))
        .send({ name: "Independent Workspace" })
        .expect(201)
    ).body._id;
  });
  test("isolates resources, rejects browser mutations from untrusted origins, and enforces viewer permissions", async () => {
    await client.get(org("/applications")).set(auth(viewer)).expect(404);
    await client
      .get(url + "/orgs/" + foreignOrg + "/applications")
      .set(auth())
      .expect(404);
    await client
      .post(url + "/auth/logout")
      .set("Origin", "https://untrusted.example.test")
      .expect(403);
    const invitation = await client
      .post(org("/settings/invitations"))
      .set(auth())
      .send({ email: viewerEmail, role: "viewer" })
      .expect(201);
    await client
      .post(url + "/orgs/invitations/accept")
      .set(auth(viewer))
      .send({ token: invitation.body.token })
      .expect(200);
    await client.get(org("/applications")).set(auth(viewer)).expect(200);
    await client
      .post(org("/applications"))
      .set(auth(viewer))
      .send({ name: "Forbidden app" })
      .expect(403);
    await client.get(org("/settings/audit")).set(auth(viewer)).expect(403);
    await client
      .get(url + "/orgs/" + foreignOrg + "/investigation-evaluations")
      .set(auth())
      .expect(404);
    expect(
      (await client.get(org("/investigation-evaluations")).set(auth(viewer)).expect(200)).body,
    ).toEqual([]);
    await client.get(org("/evaluation-benchmarks")).expect(401);
    await client
      .get(url + "/orgs/" + foreignOrg + "/evaluation-benchmarks")
      .set(auth())
      .expect(404);
    const { body: benchmarks } = await client
      .get(org("/evaluation-benchmarks"))
      .set(auth(viewer))
      .expect(200);
    expect(benchmarks).toContainEqual(
      expect.objectContaining({ id: "release-hybrid-compact", status: "complete", attempted: 8 }),
    );
    expect(benchmarks).toContainEqual(
      expect.objectContaining({
        id: "expansion-fresh-hybrid",
        provider: "ollama",
        attempted: 4,
        passed: 3,
      }),
    );
    await client.post(org("/demo/scenario")).set(auth()).send({ scenario: "downtime" }).expect(403);
  });
  test("registers a scoped application and processes telemetry once with a live update", async () => {
    const app = await client
      .post(org("/applications"))
      .set(auth())
      .send({ name: "Orders Integration Fixture" })
      .expect(201);
    appId = app.body.application._id;
    key = app.body.key.value;
    const keys = await client
      .get(org("/applications/" + appId + "/keys"))
      .set(auth())
      .expect(200);
    expect(keys.body[0]).not.toHaveProperty("hash");
    expect(keys.body[0]).not.toHaveProperty("value");
    serviceId = (
      await client
        .post(org("/services"))
        .set(auth())
        .send({ appId, name: "orders-fixture", environment: "staging", type: "api" })
        .expect(201)
    ).body._id;
    await client
      .post(url + "/orgs/" + foreignOrg + "/services")
      .set(auth(viewer))
      .send({ appId, name: "foreign-fixture", environment: "staging", type: "api" })
      .expect(404);
    await client
      .post(org("/services"))
      .set(auth())
      .send({
        appId,
        name: "schema-fixture",
        environment: "staging",
        type: "api",
        health: "healthy",
      })
      .expect(400);
    const socket: Socket = io(base, {
      auth: { accessToken: token, orgId },
      reconnection: false,
      timeout: 5000,
    });
    try {
      await new Promise<void>((resolve, reject) => {
        socket.once("connect", resolve);
        socket.once("connect_error", reject);
      });
      const update = new Promise<{ topic: string }>((resolve) => {
        const listener = (event: { topic: string }) => {
          if (event.topic === "telemetry") {
            socket.off("workspace:update", listener);
            resolve(event);
          }
        };
        socket.on("workspace:update", listener);
      });
      const timestamp = new Date().toISOString();
      const events: TelemetryEvent[] = Array.from({ length: 10 }, () => ({
        eventId: randomUUID(),
        serviceId,
        timestamp,
        kind: "request",
        statusCode: 502,
        durationMs: 180,
      }));
      events.push({
        eventId: randomUUID(),
        serviceId,
        timestamp,
        kind: "log",
        level: "ERROR",
        traceId,
        message: "Upstream payments authorization timed out token=fixture-private",
        attributes: { password: "fixture-private", route: "/checkout" },
      });
      await client
        .post(url + "/ingest/telemetry")
        .set(auth(key))
        .send({ events: [{ ...events[0], serviceId: randomUUID() }] })
        .expect(404);
      const batch = await client
        .post(url + "/ingest/telemetry")
        .set(auth(key))
        .send({ events })
        .expect(202);
      const retry = await client
        .post(url + "/ingest/telemetry")
        .set(auth(key))
        .send({ events })
        .expect(202);
      expect(retry.body.jobId).toBe(batch.body.jobId);
      expect(
        await Promise.race([
          update,
          new Promise((resolve) => setTimeout(() => resolve(null), 7500)),
        ]),
      ).toEqual({ topic: "telemetry" });
      const metrics = await client.get(org("/dashboard")).set(auth()).expect(200);
      expect(metrics.body.totals).toMatchObject({
        requests: 10,
        errorRate: 100,
        avgLatency: 180,
        availability: 0,
      });
      const correlated = await client
        .get(org("/logs?traceId=" + traceId))
        .set(auth())
        .expect(200);
      expect(correlated.body.count).toBe(1);
      expect(correlated.body.items[0].message).toContain("[REDACTED]");
      expect(correlated.body.items[0].attributes).toEqual({ route: "/checkout" });
      await client.get(org("/logs/export")).set(auth(viewer)).expect(403);
    } finally {
      socket.disconnect();
    }
  });
  test("keeps command search, operational signal and declared topology tenant scoped", async () => {
    const local = await client
      .post(org("/services"))
      .set(auth())
      .send({
        appId,
        name: "Topology Query Fixture",
        environment: "development",
        type: "worker",
        dependencyIds: [serviceId],
      })
      .expect(201);
    const outsiderPath = url + "/orgs/" + foreignOrg;
    const foreignApp = await client
      .post(outsiderPath + "/applications")
      .set(auth(viewer))
      .send({ name: "Topology Query Fixture" })
      .expect(201);
    const foreign = await client
      .post(outsiderPath + "/services")
      .set(auth(viewer))
      .send({
        appId: foreignApp.body.application._id,
        name: "Topology Query Fixture",
        environment: "staging",
        type: "api",
      })
      .expect(201);
    await client
      .patch(org("/services/" + local.body._id))
      .set(auth())
      .send({ dependencyIds: [foreign.body._id] })
      .expect(400);
    await client
      .patch(org("/services/" + local.body._id))
      .set(auth())
      .send({ dependencyIds: [local.body._id] })
      .expect(400);
    await client
      .patch(org("/services/" + local.body._id))
      .set(auth(viewer))
      .send({ dependencyIds: [] })
      .expect(403);
    const matches = await client
      .get(org("/search"))
      .query({ q: "topology query" })
      .set(auth(viewer))
      .expect(200);
    expect(matches.body).toEqual([
      {
        id: local.body._id,
        label: "Topology Query Fixture",
        kind: "service",
        detail: "development",
      },
    ]);
    const stored = await client
      .get(org("/services"))
      .query({ environment: "development" })
      .set(auth())
      .expect(200);
    expect(
      stored.body.find((item: { _id: string }) => item._id === local.body._id).dependencyIds,
    ).toEqual([serviceId]);
    expect(
      (await client.get(org("/search")).query({ q: ".*" }).set(auth()).expect(200)).body,
    ).toEqual([]);
    const signal = await client
      .get(org("/signal"))
      .query({ environment: "development" })
      .set(auth())
      .expect(200);
    expect(signal.body).toMatchObject({ active: 0, critical: 0, lastObservedAt: null });
    expect(
      Object.values(signal.body.health).reduce((sum: number, count) => sum + Number(count), 0),
    ).toBe(1);
    const audit = await client
      .get(org("/settings/audit"))
      .query({ actorId: ownerId, targetId: local.body._id })
      .set(auth())
      .expect(200);
    expect(audit.body).toHaveLength(1);
    expect(audit.body[0].action).toBe("Service registered");
  });
  test("uses same-environment declared paths and rejects foreign impact sources", async () => {
    const create = async (name: string, dependencyIds: string[] = []) =>
      (
        await client
          .post(org("/services"))
          .set(auth())
          .send({
            appId,
            name,
            environment: "development",
            type: "api",
            dependencyIds,
          })
          .expect(201)
      ).body;
    const inventory = await create("Simulated impact inventory");
    const checkout = await create("Simulated impact checkout", [inventory._id]);
    const gateway = await create("Simulated impact gateway", [checkout._id]);
    const path = org("/topology/impact");
    const result = (
      await client.get(path).query({ serviceId: inventory._id }).set(auth(viewer)).expect(200)
    ).body;
    expect(
      result.dependents.map((row: { path: Array<{ _id: string }> }) =>
        row.path.map(({ _id }) => _id),
      ),
    ).toEqual([
      [checkout._id, inventory._id],
      [gateway._id, checkout._id, inventory._id],
    ]);
    expect(result.dependents[0].service.incident).toBeUndefined();
    const mixed = await client
      .get(path)
      .query({ serviceId: [inventory._id, serviceId] })
      .set(auth());
    expect(mixed.status).toBe(422);
    await client
      .get(url + "/orgs/" + foreignOrg + "/topology/impact")
      .query({ serviceId: inventory._id })
      .set(auth(viewer))
      .expect(404);
    await client
      .get(path)
      .query({ serviceId: inventory._id, incidentId: randomUUID() })
      .set(auth())
      .expect(404);
  });

  test("indexes and retrieves a versioned runbook, verifies a signed webhook, and completes the incident lifecycle", async () => {
    const keyWord = "canaryverification" + randomUUID().slice(0, 6);
    const docs = await client
      .post(org("/knowledge"))
      .set(auth())
      .send({
        title: "Payments timeout runbook",
        kind: "markdown",
        text: "Compare upstream payments timeout diagnostics and " + keyWord,
        tags: ["payments"],
      })
      .expect(202);
    const documentId = docs.body._id;
    await until(async () => {
      const result = await client
        .get(org("/knowledge?q=" + keyWord))
        .set(auth())
        .expect(200);
      return result.body.items.length ? result.body : undefined;
    });
    const otherTenant = await client
      .get(url + "/orgs/" + foreignOrg + "/knowledge?q=" + keyWord)
      .set(auth(viewer))
      .expect(200);
    expect(otherTenant.body.items).toEqual([]);
    const config = await client
      .put(org("/applications/" + appId + "/github"))
      .set(auth())
      .send({ repository: "sentraops/fixture" })
      .expect(200);
    const delivery = randomUUID();
    const payload = JSON.stringify({
      repository: { full_name: "sentraops/fixture" },
      head_commit: {
        id: "abcdef123",
        message: "Fixture commit",
        timestamp: new Date().toISOString(),
        modified: ["src/checkout.ts"],
      },
    });
    const signature =
      "sha256=" + createHmac("sha256", config.body.secret).update(payload).digest("hex");
    const webhook = () =>
      client
        .post(url + "/webhooks/github/" + appId)
        .set("Content-Type", "application/json")
        .set("X-GitHub-Delivery", delivery)
        .set("X-GitHub-Event", "push");
    await webhook().set("X-Hub-Signature-256", signature).send(payload).expect(204);
    await webhook().set("X-Hub-Signature-256", signature).send(payload).expect(204);
    await webhook()
      .set("X-GitHub-Delivery", randomUUID())
      .set("X-Hub-Signature-256", signature)
      .send(payload)
      .expect(204);
    expect((await client.get(org("/deployments")).set(auth()).expect(200)).body).toHaveLength(1);
    const deploymentStatus = {
      repository: { full_name: "sentraops/fixture" },
      deployment: {
        id: 120,
        sha: "abcdef124",
        ref: "release-fixture",
        created_at: new Date().toISOString(),
      },
      deployment_status: {
        state: "success",
        environment: "staging",
        created_at: new Date().toISOString(),
      },
    };
    function deliverStatus(body: string, mac: string) {
      return client
        .post(url + "/webhooks/github/" + appId)
        .set("Content-Type", "application/json")
        .set("X-GitHub-Delivery", randomUUID())
        .set("X-GitHub-Event", "deployment_status")
        .set("X-Hub-Signature-256", mac)
        .send(body);
    }
    for (const item of [deploymentStatus, { ...deploymentStatus, retry: true }]) {
      const body = JSON.stringify(item);
      await deliverStatus(
        body,
        "sha256=" + createHmac("sha256", config.body.secret).update(body).digest("hex"),
      ).expect(204);
    }
    await deliverStatus(JSON.stringify(deploymentStatus), signature).expect(401);
    const changes = (await client.get(org("/deployments")).set(auth()).expect(200)).body;
    expect(changes).toHaveLength(2);
    expect(
      changes.find((item: { source: string }) => item.source === "github-deployment"),
    ).toMatchObject({
      repository: "sentraops/fixture",
      at: deploymentStatus.deployment_status.created_at,
    });
    incidentId = await until(async () => {
      const items = (await client.get(org("/incidents?severity=critical")).set(auth()).expect(200))
        .body.items;
      return items.find((item: { kind: string }) => item.kind === "error_rate")?._id;
    });
    await client
      .patch(org("/incidents/" + incidentId))
      .set(auth(viewer))
      .send({ status: "acknowledged" })
      .expect(403);
    await client
      .post(org("/incidents/" + incidentId + "/investigations"))
      .set(auth(viewer))
      .send({})
      .expect(403);
    const foreign = url + "/orgs/" + foreignOrg;
    await client
      .post(foreign + "/incidents/" + incidentId + "/investigations")
      .set(auth(viewer))
      .send({})
      .expect(404);
    await client
      .get(foreign + "/knowledge?record=" + documentId)
      .set(auth(viewer))
      .expect(404);
    await client
      .patch(org("/incidents/" + incidentId))
      .set(auth())
      .send({ status: "acknowledged", assigneeId: ownerId })
      .expect(200);
    const job = await client
      .post(org("/incidents/" + incidentId + "/investigations"))
      .set(auth())
      .send({ configuration: "hybrid" })
      .expect(202);
    const investigation = await until<Investigation>(async () => {
      const value = (
        await client
          .get(org("/investigations?record=" + job.body._id))
          .set(auth())
          .expect(200)
      ).body[0] as Investigation;
      if (value?.state === "failed") throw new Error("Investigation failed.");
      return value?.state === "completed" ? value : undefined;
    });
    expect(investigation.mode).toBe("deterministic");
    const measuredRuns = (
      await client.get(org("/investigation-evaluations")).set(auth()).expect(200)
    ).body;
    expect(measuredRuns).toContainEqual(
      expect.objectContaining({
        configuration: "hybrid",
        mode: "deterministic",
        model: null,
        averageQueueMs: expect.any(Number),
        retries: 0,
        providerFailures: 0,
        providerTimeouts: 0,
        inputTokens: null,
        outputTokens: null,
      }),
    );
    expect(investigation.configuration).toBe("hybrid");
    expect(investigation.verification?.method).toBe("citation-scope");
    expect(investigation.tools).toHaveLength(8);
    expect(investigation.report?.status).toBe("investigated");
    const dashboard = (
      await client
        .get(org("/dashboard?appId=" + appId))
        .set(auth())
        .expect(200)
    ).body;
    expect(dashboard.incidentSeverity.critical).toBeGreaterThan(0);
    expect(dashboard.investigations[0]._id).toBe(investigation._id);
    expect(dashboard.investigations[0].evidence).toBeUndefined();
    const foreignDashboard = (
      await client
        .get(foreign + "/dashboard")
        .set(auth(viewer))
        .expect(200)
    ).body;
    expect(foreignDashboard.investigations).toEqual([]);
    const ids = new Set(investigation.evidence?.map((entry: Evidence) => entry.id));
    expect(
      investigation.report?.hypotheses.every((hypothesis) =>
        hypothesis.supporting.every((citation) => ids.has(citation)),
      ),
    ).toBe(true);
    await client
      .patch(org("/investigations/" + investigation._id))
      .set(auth())
      .send({ action: "approve" })
      .expect(200);
    await client
      .post(org("/incidents/" + incidentId + "/comments"))
      .set(auth())
      .send({ text: "Confirmed elevated request errors." })
      .expect(201);
    await client
      .patch(org("/incidents/" + incidentId))
      .set(auth())
      .send({ status: "resolved" })
      .expect(400);
    await client
      .patch(org("/incidents/" + incidentId))
      .set(auth())
      .send({ status: "resolved", resolution: "The test upstream service recovered." })
      .expect(200);
    await client
      .patch(org("/incidents/" + incidentId))
      .set(auth())
      .send({ status: "open" })
      .expect(409);
    const report = await client
      .get(org("/incidents/" + incidentId + "/postmortem?format=json"))
      .set(auth())
      .expect(200);
    expect(report.body.incident.resolution).toBe("The test upstream service recovered.");
    await until(async () => {
      const archived = await client
        .get(org("/incidents/" + incidentId + "/postmortem?format=json&snapshot=resolution"))
        .set(auth());
      if (archived.status === 404) return undefined;
      expect(archived.status).toBe(200);
      expect(archived.body.incident.resolution).toBe("The test upstream service recovered.");
      return archived.body;
    });
    expect((await client.get(org("/analytics")).set(auth()).expect(200)).body.history[0]._id).toBe(
      incidentId,
    );
    await until(async () => {
      const notices = (await client.get(org("/notifications")).set(auth()).expect(200)).body as {
        _id: string;
        title: string;
      }[];
      return notices.find((item) => item.title === "Investigation ready for review");
    });
    const threadId = randomUUID();
    const response = await client
      .post(org("/assistant"))
      .set(auth())
      .send({ threadId, question: "Which service has the highest error rate?" })
      .expect(200);
    expect(response.body.text).toContain("orders-fixture");
    expect(
      (
        await client
          .get(org("/assistant?threadId=" + threadId))
          .set(auth(viewer))
          .expect(200)
      ).body,
    ).toEqual([]);
    const streamed = await fetch(base + org("/assistant"), {
      method: "POST",
      headers: { ...auth(), accept: "text/event-stream", "content-type": "application/json" },
      body: JSON.stringify({ threadId, question: "Which service has the highest error rate?" }),
    });
    expect(streamed.headers.get("content-type")).toContain("text/event-stream");
    const chunks = await streamed.text();
    expect(chunks).toContain("event: progress");
    expect(chunks).toContain("event: complete");
    expect(chunks).toContain("orders-fixture");
    const next = await client
      .put(org("/knowledge/" + documentId))
      .set(auth())
      .send({
        title: "Updated runbook",
        kind: "markdown",
        text: "Check connection pool occupancy before changing limits.",
      })
      .expect(202);
    expect(next.body.version).toBe(2);
    const prior = await client
      .get(org("/knowledge?record=" + documentId + "&version=1"))
      .set(auth())
      .expect(200);
    expect(prior.body.document.text).toContain(keyWord);
    await client
      .delete(org("/knowledge/" + documentId))
      .set(auth())
      .expect(204);
    await client
      .get(org("/knowledge?record=" + documentId))
      .set(auth())
      .expect(404);
  });
  test("compares recorded deployment windows and limits markers to the selected application", async () => {
    const app = (
      await client
        .post(org("/applications"))
        .set(auth())
        .send({
          name: "Simulated deployment comparison application",
        })
        .expect(201)
    ).body;
    const service = (
      await client
        .post(org("/services"))
        .set(auth())
        .send({
          appId: app.application._id,
          name: "Simulated release API",
          environment: "development",
          type: "api",
        })
        .expect(201)
    ).body;
    function submit(after: boolean) {
      const timestamp = new Date(Date.now() - (after ? 0 : 30000)).toISOString();
      const events = Array.from({ length: 24 }, (_, index) => ({
        eventId: randomUUID(),
        serviceId: service._id,
        kind: "request",
        timestamp,
        statusCode: after && index < 12 ? 503 : 200,
        durationMs: after ? 340 : 100,
      }));
      return client
        .post(url + "/ingest/telemetry")
        .set(auth(app.key.value))
        .send({ events })
        .expect(202);
    }
    await submit(false);
    const release = (
      await client
        .post(org("/deployments"))
        .set(auth())
        .send({
          appId: app.application._id,
          serviceId: service._id,
          environment: "development",
          version: "simulated-v2",
        })
        .expect(201)
    ).body;
    await client
      .post(org("/deployments"))
      .set(auth())
      .send({
        appId,
        environment: "development",
        version: "other-application-release",
      })
      .expect(201);
    await submit(true);
    const lookup = org("/deployments/" + release._id + "/impact");
    const comparison = await until(async () => {
      const body = (await client.get(lookup).set(auth(viewer)).expect(200)).body;
      return body.incidents.length ? body : undefined;
    });
    expect(comparison).toMatchObject({
      state: "possible_regression",
      postWindowComplete: false,
      before: { requests: 24, failures: 0, averageLatencyMs: 100 },
      after: { requests: 24, failures: 12, averageLatencyMs: 340 },
      signals: ["error_rate", "latency"],
      overlappingChanges: [],
    });
    const dashboard = (
      await client.get(org("/dashboard")).query({ serviceId: service._id }).set(auth()).expect(200)
    ).body;
    expect(dashboard.deployments.map((item: { version: string }) => item.version)).toEqual([
      "simulated-v2",
    ]);
    await client
      .get(url + "/orgs/" + foreignOrg + "/deployments/" + release._id + "/impact")
      .set(auth(viewer))
      .expect(404);
  });

  test("measures scoped objectives from eligible, deduplicated requests and persists one burn episode", async () => {
    const app = await client
      .post(org("/applications"))
      .set(auth())
      .send({
        name: "Simulated reliability application",
      })
      .expect(201);
    const service = await client
      .post(org("/services"))
      .set(auth())
      .send({
        appId: app.body.application._id,
        name: "Reliability fixture API",
        environment: "development",
        type: "api",
      })
      .expect(201);
    const foreign = url + "/orgs/" + foreignOrg;
    const path = "/reliability/objectives";
    const settings = {
      name: "Simulated request availability",
      indicator: "availability",
      latencyMs: null,
      targetPercent: 99,
      windowHours: 1,
      minSamples: 5,
      alertsEnabled: true,
    };
    const base = { ...settings, serviceId: service.body._id };
    await client.post(org(path)).set(auth(viewer)).send(base).expect(403);
    await client
      .post(foreign + path)
      .set(auth(viewer))
      .send(base)
      .expect(404);
    const objective = (await client.post(org(path)).set(auth()).send(base).expect(201)).body;
    const detail = path + "/" + objective._id;
    await client
      .get(foreign + detail)
      .set(auth(viewer))
      .expect(404);
    const empty = (await client.get(org(detail)).set(auth(viewer)).expect(200)).body;
    expect(empty.summary).toMatchObject({ total: 0, sliPercent: null });
    const latency = (
      await client
        .post(org(path))
        .set(auth())
        .send({
          ...base,
          name: "Simulated request latency",
          indicator: "latency",
          latencyMs: 150,
          alertsEnabled: false,
        })
        .expect(201)
    ).body;
    const timestamp = new Date().toISOString();
    const events: TelemetryEvent[] = Array.from({ length: 12 }, (_, index) => ({
      eventId: randomUUID(),
      serviceId: service.body._id,
      timestamp,
      kind: "request",
      statusCode: index < 4 ? 503 : 200,
      durationMs: index < 6 ? 151 : 150,
    }));
    const lateBeforeRevision = {
      ...events[0],
      eventId: randomUUID(),
      timestamp: new Date(Date.now() - 60000).toISOString(),
    };
    await client
      .post(url + "/ingest/telemetry")
      .set(auth(app.body.key.value))
      .send({ events: [...events, lateBeforeRevision] })
      .expect(202);
    await client
      .post(url + "/ingest/telemetry")
      .set(auth(app.body.key.value))
      .send({ events: [events[0]] })
      .expect(202);
    const read = async () => (await client.get(org(detail)).set(auth()).expect(200)).body;
    await expect.poll(async () => (await read()).summary.total, { timeout: 8000 }).toBe(12);
    const availability = await read();
    expect(availability.summary).toMatchObject({ bad: 4, allowedBad: 0.12, remainingBad: 0 });
    expect(availability.signals.map((signal: { state: string }) => signal.state)).toEqual([
      "breached",
      "outside_window",
    ]);
    const latencyResult = (
      await client
        .get(org(path + "/" + latency._id))
        .set(auth())
        .expect(200)
    ).body;
    expect(latencyResult.summary).toMatchObject({ bad: 6, total: 12, sliPercent: 50 });
    await expect
      .poll(async () => (await read()).episodes[0]?.delivered, { timeout: 38000, interval: 500 })
      .toBe(true);
    const [opened] = (await read()).episodes;
    await expect
      .poll(async () => (await read()).episodes[0]?.lastEvaluatedAt, {
        timeout: 38000,
        interval: 800,
      })
      .not.toBe(opened.lastEvaluatedAt);
    expect((await read()).episodes).toHaveLength(1);
    const alerts = (await client.get(org("/notifications")).set(auth()).expect(200)).body;
    expect(alerts.filter((item: { title: string }) => item.title.includes(base.name))).toHaveLength(
      1,
    );
    await client
      .put(org(detail))
      .set(auth())
      .send({ ...settings, revision: 1, targetPercent: 99.9 })
      .expect(200);
    await client
      .put(org(detail))
      .set(auth())
      .send({ ...settings, revision: 1 })
      .expect(409);
    expect(await read()).toMatchObject({
      objective: { revision: 2, targetPercent: 99.9 },
      summary: { total: 0, sliPercent: null },
      episodes: [{ _id: opened._id, active: false }],
    });
  }, 90000);

  test("binds human approval and verifies one execution of isolated demo recovery", async () => {
    const demo = (await client.post(url + "/demo/session").expect(201)).body.accessToken;
    const [workspace] = (
      await client
        .get(url + "/orgs")
        .set(auth(demo))
        .expect(200)
    ).body;
    const root = url + "/orgs/" + workspace._id;
    const fault = (
      await client
        .post(root + "/demo/scenario")
        .set(auth(demo))
        .send({ scenario: "database_timeout" })
        .expect(202)
    ).body;
    const incident = await until(async () => {
      const available = (
        await client
          .get(root + "/incidents")
          .query({ serviceId: fault.serviceId })
          .set(auth(demo))
          .expect(200)
      ).body.items;
      return available.find((entry: { kind: string }) => entry.kind === "database");
    });
    const incidentPath = root + "/incidents/" + incident._id;
    const run = (
      await client
        .post(incidentPath + "/investigations")
        .set(auth(demo))
        .send({})
        .expect(202)
    ).body;
    await until(async () => {
      const [record] = (
        await client
          .get(root + "/investigations")
          .query({ record: run._id })
          .set(auth(demo))
          .expect(200)
      ).body;
      return record?.state === "completed" ? record : undefined;
    });
    const invite = (
      await client
        .post(root + "/settings/invitations")
        .set(auth(demo))
        .send({ email: viewerEmail, role: "engineer" })
        .expect(201)
    ).body;
    await client
      .post(url + "/orgs/invitations/accept")
      .set(auth(viewer))
      .send({ token: invite.token })
      .expect(200);
    const payload = {
      action: "restore_simulated_service",
      investigationId: run._id,
      requestId: randomUUID(),
    };
    const create = (requestId = payload.requestId) =>
      client
        .post(incidentPath + "/remediations")
        .set(auth(demo))
        .send({ ...payload, requestId });
    await client
      .post(org("/incidents/" + incidentId + "/remediations"))
      .set(auth())
      .send(payload)
      .expect(403);
    const cancelled = (await create().expect(201)).body;
    const cancelledPath = root + "/remediations/" + cancelled._id;
    await client.patch(cancelledPath).set(auth(demo)).send({ action: "cancel" }).expect(200);
    await client
      .patch(cancelledPath)
      .set(auth(demo))
      .send({ action: "approve", binding: cancelled.binding })
      .expect(409);
    const key = randomUUID();
    const proposal = (await create(key).expect(201)).body;
    expect((await create(key).expect(200)).body._id).toBe(proposal._id);
    await create(randomUUID()).expect(409);
    const plan = root + "/remediations/" + proposal._id;
    await client.patch(plan).set(auth(demo)).send({ action: "validate" }).expect(200);
    await client
      .patch(plan)
      .set(auth(viewer))
      .send({ action: "approve", binding: proposal.binding })
      .expect(403);
    await client
      .patch(org("/remediations/" + proposal._id))
      .set(auth())
      .send({ action: "approve", binding: proposal.binding })
      .expect(404);
    await client
      .patch(plan)
      .set(auth(demo))
      .send({ action: "approve", binding: "0".repeat(64) })
      .expect(409);
    await client
      .patch(plan)
      .set(auth(demo))
      .send({ action: "approve", binding: proposal.binding })
      .expect(200);
    await client
      .patch(plan)
      .set(auth(demo))
      .send({ action: "approve", binding: proposal.binding })
      .expect(409);
    const verified = await until(async () => {
      const plans = (
        await client
          .get(incidentPath + "/remediations")
          .set(auth(demo))
          .expect(200)
      ).body;
      const current = plans.find((item: { _id: string }) => item._id === proposal._id);
      if (current.state === "failed") throw new Error("Simulated recovery failed verification.");
      return current.state === "succeeded" ? current : undefined;
    });
    expect(verified.verification.healthyRequests).toBe(32);
    expect(verified.history.map((item: { state: string }) => item.state)).toEqual([
      "proposed",
      "validated",
      "awaiting_approval",
      "approved",
      "executing",
      "succeeded",
    ]);
    await create(randomUUID()).expect(409);
    await client
      .patch(root + "/investigations/" + run._id)
      .set(auth(demo))
      .send({ action: "approve" })
      .expect(200);
    await client
      .patch(incidentPath)
      .set(auth(demo))
      .send({
        status: "resolved",
        resolution: "Confirmed healthy requests in the isolated workspace.",
      })
      .expect(200);
    const replayPath = incidentPath + "/replay";
    const replay = (await client.get(replayPath).set(auth(demo)).expect(200)).body;
    expect(replay.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: "open" }),
        expect.objectContaining({ remediation: "succeeded" }),
        expect.objectContaining({ kind: "telemetry" }),
        expect.objectContaining({ kind: "investigation", title: "Investigation completed" }),
        expect.objectContaining({ kind: "review", title: "Investigation approve" }),
        expect.objectContaining({ status: "resolved" }),
      ]),
    );
    const times = replay.events.map((item: { at: string }) => item.at);
    expect(times).toEqual([...times].sort());
    const engineerReplay = (await client.get(replayPath).set(auth(viewer)).expect(200)).body;
    expect(engineerReplay.events.some((item: { kind: string }) => item.kind === "review")).toBe(
      false,
    );
    await client
      .get(org("/incidents/" + incident._id + "/replay"))
      .set(auth())
      .expect(404);
    const plans = (
      await client
        .get(incidentPath + "/remediations")
        .set(auth(demo))
        .expect(200)
    ).body;
    expect(plans.find((item: { _id: string }) => item._id === proposal._id).history).toEqual(
      verified.history,
    );
  }, 30000);

  test("revokes ingestion keys and active sessions", async () => {
    const keys = (
      await client
        .get(org("/applications/" + appId + "/keys"))
        .set(auth())
        .expect(200)
    ).body;
    await client
      .delete(org("/applications/" + appId + "/keys/" + keys[0]._id))
      .set(auth())
      .expect(204);
    await client
      .post(url + "/ingest/telemetry")
      .set(auth(key))
      .send({ events: [] })
      .expect(401);
    const session = await client
      .post(url + "/auth/login")
      .send({ email: ownerEmail, password })
      .expect(200);
    const cookie = session.headers["set-cookie"][0].split(";")[0];
    await client
      .post(url + "/auth/logout")
      .set("Cookie", cookie)
      .expect(204);
    await client
      .get(url + "/auth/me")
      .set(auth(session.body.accessToken))
      .expect(401);
  });
});
