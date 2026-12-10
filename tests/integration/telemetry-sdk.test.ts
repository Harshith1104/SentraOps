import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "vitest";
import request from "supertest";
import { context, SpanKind, trace } from "@opentelemetry/api";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";

const base = process.env.TEST_API_URL ?? "http://127.0.0.1:4000";

test("a scoped adaptive latency rule adapts to history and groups a below-fixed-threshold incident", async () => {
  const client = request(base);
  const signup = await client
    .post("/api/v1/auth/register")
    .send({
      name: "Adaptive Fixture",
      email: randomUUID() + "@example.test",
      password: "Fixture telemetry password 123!",
    })
    .expect(201);
  const authorization = { Authorization: "Bearer " + signup.body.accessToken };
  const org = (
    await client
      .post("/api/v1/orgs")
      .set(authorization)
      .send({ name: "Adaptive fixture" })
      .expect(201)
  ).body;
  const scope = "/api/v1/orgs/" + org._id;
  const app = (
    await client
      .post(scope + "/applications")
      .set(authorization)
      .send({ name: "Adaptive sample" })
      .expect(201)
  ).body;
  const service = (
    await client
      .post(scope + "/services")
      .set(authorization)
      .send({
        appId: app.application._id,
        name: "adaptive-api",
        type: "api",
        environment: "development",
      })
      .expect(201)
  ).body;
  const rule = {
    kind: "latency",
    threshold: 650,
    minSamples: 8,
    windowSeconds: 30,
    cooldownSeconds: 90,
    severity: "high",
    enabled: true,
  };
  await client
    .put(scope + "/rules")
    .set(authorization)
    .send({ ...rule, adaptive: { sensitivity: 3.5 } })
    .expect(200);
  const now = Date.now();
  const observations = (durationMs: number, age: number) =>
    Array.from({ length: 9 }, () => ({
      eventId: randomUUID(),
      serviceId: service._id,
      kind: "request",
      statusCode: 200,
      durationMs,
      timestamp: new Date(now - age).toISOString(),
    }));
  const events = [
    ...Array.from({ length: 8 }, (_, index) => observations(100, 75000 + 30000 * index)).flat(),
    ...observations(240, 300),
  ];
  const submit = () =>
    client
      .post("/api/v1/ingest/telemetry")
      .set("Authorization", "Bearer " + app.key.value)
      .send({ events })
      .expect(202);
  await submit();
  await submit();
  const read = async () =>
    (
      await client
        .get(scope + "/incidents")
        .set(authorization)
        .query({ serviceId: service._id })
        .expect(200)
    ).body.items;
  await expect
    .poll(async () => (await read()).filter((item: { kind: string }) => item.kind === "latency"), {
      timeout: 10000,
    })
    .toMatchObject([
      { description: expect.stringContaining("Observed p95 240 ms. Typical p95 100 ms") },
    ]);
  await client
    .put(scope + "/rules")
    .set(authorization)
    .send(rule)
    .expect(200);
  const rules = (
    await client
      .get(scope + "/rules")
      .set(authorization)
      .expect(200)
  ).body;
  expect(rules.find((item: { kind: string }) => item.kind === "latency").adaptive).toBeUndefined();
});

test("an independent OpenTelemetry HTTP JSON exporter writes scoped parent and child spans", async () => {
  const client = request(base);
  const signup = await client
    .post("/api/v1/auth/register")
    .send({
      name: "OTLP Fixture",
      email: randomUUID() + "@example.test",
      password: "Fixture telemetry password 123!",
    })
    .expect(201);
  const headers = { Authorization: "Bearer " + signup.body.accessToken };
  const org = (
    await client
      .post("/api/v1/orgs")
      .set(headers)
      .send({ name: "OTLP Fixture Workspace" })
      .expect(201)
  ).body;
  const path = "/api/v1/orgs/" + org._id;
  const app = (
    await client
      .post(path + "/applications")
      .set(headers)
      .send({ name: "Independent OTLP" })
      .expect(201)
  ).body;
  const name = "otlp-independent-service";
  const service = (
    await client
      .post(path + "/services")
      .set(headers)
      .send({
        appId: app.application._id,
        name,
        type: "api",
        environment: "development",
      })
      .expect(201)
  ).body;
  const endpoint = "/api/v1/ingest/otlp/v1/traces";
  const authorization = { Authorization: "Bearer " + app.key.value };
  await client.post(endpoint).send({ resourceSpans: [] }).expect(401);
  const sdk = new NodeSDK({
    serviceName: name,
    traceExporter: new OTLPTraceExporter({ url: base + endpoint, headers: authorization }),
  });
  sdk.start();
  const tracer = trace.getTracer("sentraops-otlp-test");
  const root = tracer.startSpan("incoming request", { kind: SpanKind.SERVER });
  const child = tracer.startSpan(
    "dependent request",
    { kind: SpanKind.CLIENT },
    trace.setSpan(context.active(), root),
  );
  child.end();
  root.end();
  await sdk.shutdown();
  const rootId = root.spanContext();
  const traceUrl = path + "/traces/" + rootId.traceId;
  await expect
    .poll(async () => (await client.get(traceUrl).set(headers)).body.spans?.length, {
      timeout: 10000,
    })
    .toBe(2);
  const result = (await client.get(traceUrl).set(headers).expect(200)).body;
  expect(result.spans).toContainEqual(
    expect.objectContaining({
      serviceId: service._id,
      spanId: child.spanContext().spanId,
      parentSpanId: rootId.spanId,
      kind: "client",
    }),
  );
  const nano = String(BigInt(Date.now()) * 1_000_000n);
  const partial = await client
    .post(endpoint)
    .set(authorization)
    .send({
      resourceSpans: [
        {
          resource: {
            attributes: [{ key: "service.name", value: { stringValue: "foreign-service" } }],
          },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: rootId.traceId,
                  spanId: rootId.spanId,
                  name: "foreign",
                  startTimeUnixNano: nano,
                  endTimeUnixNano: nano,
                },
              ],
            },
          ],
        },
      ],
    })
    .expect(200);
  expect(partial.body.partialSuccess.rejectedSpans).toBe("1");
});

function listen(server: Server) {
  return new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
  });
}
function close(server: Server) {
  return new Promise<void>((resolve) => server.close(() => resolve()));
}

test("the sample SDK sends scoped telemetry with a real OpenTelemetry trace ID", async () => {
  const packets: { path?: string; bytes: number }[] = [];
  const sink = createServer((req, res) => {
    let bytes = 0;
    req.on("data", (data: Buffer) => {
      bytes += data.length;
    });
    req.on("end", () => {
      packets.push({ path: req.url, bytes });
      res.writeHead(200).end();
    });
  });
  const client = request(base);
  const signup = await client
    .post("/api/v1/auth/register")
    .send({
      name: "SDK Fixture",
      email: randomUUID() + "@example.test",
      password: "Fixture telemetry password 123!",
    })
    .expect(201);
  const headers = { Authorization: "Bearer " + signup.body.accessToken };
  const org = (
    await client
      .post("/api/v1/orgs")
      .set(headers)
      .send({ name: "SDK Fixture Workspace" })
      .expect(201)
  ).body;
  const prefix = "/api/v1/orgs/" + org._id;
  const app = (
    await client
      .post(prefix + "/applications")
      .set(headers)
      .send({ name: "OpenTelemetry sample" })
      .expect(201)
  ).body;
  const service = (
    await client
      .post(prefix + "/services")
      .set(headers)
      .send({
        appId: app.application._id,
        name: "SDK checkout",
        type: "api",
        environment: "development",
      })
      .expect(201)
  ).body;
  const inventory = (
    await client
      .post(prefix + "/services")
      .set(headers)
      .send({
        appId: app.application._id,
        name: "SDK inventory",
        type: "api",
        environment: "development",
      })
      .expect(201)
  ).body;
  const sinkPort = await listen(sink);
  const reservation = createServer();
  const samplePort = await listen(reservation);
  await close(reservation);
  const processHandle = spawn(
    process.execPath,
    [
      "--import",
      "tsx",
      "--import",
      "./apps/api/src/tracing.ts",
      "demo/sample-application/server.ts",
    ],
    {
      env: {
        ...process.env,
        SAMPLE_API_URL: base,
        SAMPLE_SERVICE_ID: service._id,
        SAMPLE_DEPENDENCY_SERVICE_ID: inventory._id,
        SAMPLE_FAULT: "true",
        SAMPLE_API_KEY: app.key.value,
        SAMPLE_PORT: String(samplePort),
        OTEL_SERVICE_NAME: "sentraops-sdk-fixture",
        OTEL_BSP_SCHEDULE_DELAY: "100",
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: "http://127.0.0.1:" + sinkPort + "/v1/traces",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  processHandle.stdout.on("data", (chunk) => {
    output = (output + chunk).slice(-2000);
  });
  processHandle.stderr.on("data", (chunk) => {
    output = (output + chunk).slice(-2000);
  });
  try {
    await expect.poll(() => output, { timeout: 7500 }).toContain("sample listening");
    const reply = await fetch("http://127.0.0.1:" + samplePort + "/demo/checkout-api");
    expect(reply.status).toBe(200);
    const traceId = reply.headers.get("x-trace-id");
    expect(traceId).toMatch(/^[a-f0-9]{32}$/);
    await expect
      .poll(
        async () => {
          const row = await client
            .get(prefix + "/logs?traceId=" + traceId)
            .set(headers)
            .expect(200);
          return row.body.items[0]?.traceId;
        },
        { timeout: 7500 },
      )
      .toBe(traceId);
    const traceResult = async (trace: string) =>
      (await client.get(prefix + "/traces/" + trace).set(headers)).body;
    await expect
      .poll(async () => (await traceResult(traceId!)).spans?.length, { timeout: 7500 })
      .toBe(2);
    const recorded = await traceResult(traceId!);
    expect(recorded.complete).toBe(true);
    const [root, child] = recorded.spans;
    expect(root.serviceId).toBe(service._id);
    expect(child).toMatchObject({
      serviceId: inventory._id,
      parentSpanId: root.spanId,
      relationship: "child",
      status: "ok",
    });
    expect(recorded.elapsedMs).toBe(root.durationMs);
    expect(root.exclusiveMs).toBe(root.durationMs - child.durationMs);
    expect(recorded.logs).toContainEqual(
      expect.objectContaining({ message: "Simulated inventory request served" }),
    );
    const impact = await client
      .get(prefix + "/topology/impact")
      .query({ serviceId: inventory._id })
      .set(headers)
      .expect(200);
    expect(impact.body.dependents).toEqual([]);
    expect(impact.body.observed).toContainEqual({
      caller: "SDK checkout",
      callee: "SDK inventory",
      traceId,
      declared: false,
    });
    const foreign = (
      await client
        .post("/api/v1/orgs")
        .set(headers)
        .send({ name: "Separate trace workspace" })
        .expect(201)
    ).body;
    await client
      .get("/api/v1/orgs/" + foreign._id + "/traces/" + traceId)
      .set(headers)
      .expect(404);
    const fault = await fetch(
      "http://127.0.0.1:" + samplePort + "/demo/checkout-api?fault=database_timeout",
    );
    expect(fault.status).toBe(503);
    const faultTrace = fault.headers.get("x-trace-id")!;
    await expect
      .poll(async () => (await traceResult(faultTrace)).spans?.length, { timeout: 7500 })
      .toBe(2);
    expect((await traceResult(faultTrace)).spans[1]).toMatchObject({
      serviceId: inventory._id,
      status: "error",
    });
    const failures = await client
      .get(prefix + "/traces?status=error&serviceId=" + inventory._id)
      .set(headers)
      .expect(200);
    expect(failures.body.items.map((row: { traceId: string }) => row.traceId)).toEqual([
      faultTrace,
    ]);
    await expect
      .poll(
        () => packets.filter((packet) => packet.path === "/v1/traces" && packet.bytes > 40).length,
        { timeout: 7500 },
      )
      .toBeGreaterThan(0);
  } finally {
    processHandle.kill();
    await close(sink);
  }
});
