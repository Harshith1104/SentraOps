import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { pinoHttp } from "pino-http";
import mongoose from "mongoose";
import swagger from "swagger-ui-express";
import { collectDefaultMetrics, Histogram, Registry } from "@prometheus-io/client";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import { env, origins } from "../../../packages/config/env.js";
import { id } from "../../../packages/shared/contracts.js";
import authRouter, { signedIn, tenant } from "./auth.js";
import { githubAuth } from "./github-auth.js";
import { assistantRouter } from "./agent.js";
import { deployRouter, webhooks } from "./deployments.js";
import { catalog, ingestion, observations } from "./telemetry.js";
import { incidentRouter } from "./incidents.js";
import { knowledgeRouter } from "./knowledge.js";
import { reliabilityRouter } from "./reliability.js";
import { tracesRouter } from "./trace-explorer.js";
import { otlpTraces } from "./otlp.js";
import { impactRouter } from "./impact.js";
import { deploymentImpactRouter } from "./deployment-impact.js";
import { remediationsRouter } from "./remediations.js";
import { replayRouter } from "./replay.js";
import { demoPublic, demoRouter } from "./demo.js";
import { Notifications } from "./db.js";
import { orgRouter, settingsRouter } from "./organizations.js";
import { duplicate, findOr404, HttpError, logger, parse, redisPing } from "./runtime.js";
import { openapi } from "./openapi.js";

const metrics = new Registry();
collectDefaultMetrics({ register: metrics, prefix: "sentraops_" });
const durations = new Histogram({
  name: "sentraops_http_duration_seconds",
  help: "API request duration by method and status",
  labelNames: ["method", "status"],
  registers: [metrics],
});

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (env.TRUST_PROXY === "true") app.set("trust proxy", env.TRUST_PROXY_HOPS);
  app.use(
    pinoHttp({
      logger,
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url?.split("?")[0] }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
      genReqId: (req, res) => {
        const supplied = req.headers["x-request-id"];
        const requestId =
          typeof supplied === "string" && /^[A-Za-z0-9._-]{1,80}$/.test(supplied)
            ? supplied
            : randomUUID();
        res.setHeader("x-request-id", requestId);
        return requestId;
      },
      autoLogging: { ignore: (req) => ["/health", "/ready", "/metrics"].includes(req.url ?? "") },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => callback(null, !origin || origins.includes(origin)),
      credentials: true,
    }),
  );
  app.use((req, res, next) => {
    const stop = durations.startTimer();
    const span = trace.getActiveSpan();
    span?.setAttribute("sentraops.request_id", String(req.id));
    res.on("finish", () => {
      stop({ method: req.method, status: String(res.statusCode) });
      if (res.statusCode >= 500) span?.setStatus({ code: SpanStatusCode.ERROR });
    });
    next();
  });
  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "sentraops-api" });
  });
  app.get("/ready", async (_req, res) => {
    try {
      if (mongoose.connection.readyState !== 1) throw new Error("MongoDB unavailable");
      await Promise.all([mongoose.connection.db?.admin().ping(), redisPing()]);
      res.json({ status: "ready" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
  app.get("/metrics", async (_req, res) => {
    res.type(metrics.contentType).send(await metrics.metrics());
  });
  app.get("/api/v1/openapi.json", (_req, res) => {
    res.json(openapi);
  });
  app.use(
    "/api/docs",
    helmet({
      contentSecurityPolicy: {
        directives: {
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
        },
      },
    }),
    swagger.serve,
    swagger.setup(openapi),
  );
  app.use(
    "/api/v1",
    rateLimit({
      windowMs: 60000,
      limit: 660,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Request rate limit reached." },
    }),
  );
  app.use("/api/v1", (req, _res, next) => {
    const origin = req.get("origin");
    if (origin && !origins.includes(origin) && !["GET", "HEAD", "OPTIONS"].includes(req.method))
      throw new HttpError(403, "Origin is not allowed.");
    next();
  });
  app.use("/api/v1/webhooks", webhooks);
  app.use("/api/v1/ingest", express.json({ limit: "600kb" }), ingestion);
  app.use("/api/v1/ingest/otlp", otlpTraces);
  app.use(express.json({ limit: "3mb" }), cookieParser());
  app.use("/api/v1/auth", authRouter);
  if (env.PUBLIC_DEMO_ONLY !== "true") app.use("/api/v1/auth/github", githubAuth);
  app.use("/api/v1/demo", demoPublic);
  app.use("/api/v1/orgs/:orgId/settings", settingsRouter);
  app.use("/api/v1/orgs", orgRouter);
  const workspace = express.Router({ mergeParams: true });
  workspace.use(signedIn, tenant);
  workspace.use(
    catalog,
    observations,
    incidentRouter,
    knowledgeRouter,
    deployRouter,
    assistantRouter,
    demoRouter,
    reliabilityRouter,
    tracesRouter,
    impactRouter,
    deploymentImpactRouter,
    remediationsRouter,
    replayRouter,
  );
  workspace.get("/capabilities", (_req, res) =>
    res.json({
      aiProvider: env.AI_PROVIDER,
      atlas: Boolean(process.env.ATLAS_VECTOR_INDEX),
      demo: env.DEMO_ENABLED === "true",
      smtp: Boolean(env.SMTP_URL),
    }),
  );
  workspace.get("/notifications", async (req, res) => {
    res.json(
      await Notifications.find({ orgId: req.tenant.orgId, userId: req.identity.userId })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    );
  });
  workspace.patch("/notifications/:notificationId", async (req, res) => {
    res.json(
      await findOr404(
        Notifications.findOneAndUpdate(
          {
            _id: parse(id, req.params.notificationId),
            orgId: req.tenant.orgId,
            userId: req.identity.userId,
          },
          { $set: { read: true } },
          { new: true },
        ).lean(),
      ),
    );
  });
  app.use("/api/v1/orgs/:orgId", workspace);
  app.use((_req, _res, next) => next(new HttpError(404, "Endpoint not found.")));
  const errors: ErrorRequestHandler = (error: unknown, req, res, next) => {
    if (res.headersSent) return next(error);
    const http =
      error instanceof HttpError
        ? error
        : duplicate(error)
          ? new HttpError(409, "A record with these values already exists.")
          : error instanceof SyntaxError && "body" in error
            ? new HttpError(400, "Malformed JSON.")
            : typeof error === "object" &&
                error !== null &&
                "type" in error &&
                error.type === "entity.too.large"
              ? new HttpError(413, "Request body is too large.")
              : new HttpError(500, "Request could not be completed.");
    if (http.status >= 500)
      req.log.error(
        {
          err: {
            name: error instanceof Error ? error.name : typeof error,
            code: typeof error === "object" && error && "code" in error ? error.code : undefined,
          },
        },
        "Request failed",
      );
    res.status(http.status).json({ error: http.message, requestId: req.id });
  };
  app.use(errors);
  return app;
}
