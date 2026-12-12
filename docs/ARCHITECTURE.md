# Architecture

The live analysis queue applies one deadline across at most three service scopes. A narrow single-service follow-up can look for a distinct mechanism using untouched eligible logs. The resulting report still resolves every citation against persisted, tenant-scoped evidence. [AI engineering](AI_ENGINEERING.md)

The zero-cost demo keeps the service boundaries on one ARM64 VM. Caddy terminates HTTPS, Nginx serves the frontend on loopback, and MongoDB, Redis and Python stay on the Compose network. Independent credentials, a dedicated database and an isolated queue prefix separate the demo from private deployments. [Deployment](DEPLOYMENT.md)

SentraOps follows a modular monolith. Express route modules validate request contracts, enforce policies and call domain operations. Mongoose models own field definitions and indexes. The worker calls the same domain operations through bounded Redis jobs. FastAPI receives a limited evidence package instead of direct database access. The React application talks to Express through a same-origin proxy.

```mermaid
flowchart TB
  User["Engineer"] --> Web["React and RTK Query"]
  Web --> API["Express REST and tenant policy"]
  Web <-->|workspace invalidation| Socket["Socket.IO"]
  SDK["Telemetry SDK and connected services"] --> API
  API --> Data[("MongoDB")]
  API --> Queue[("Redis and BullMQ")]
  Queue --> Worker["Detection, indexing, investigation and notifications"]
  Worker --> Data
  Worker --> Live["Redis Pub/Sub"]
  Live --> Socket
  API --> AI["FastAPI"]
  Worker --> AI
  AI -. configuration .-> Model["OpenAI-compatible, Gemini or Ollama"]
```

**Boundary ownership.** Express owns identity, authorization, and workspace data. Workers receive explicit organization and record identifiers and reapply scope at each database operation. FastAPI validates payload shape and citations and has no credentials for MongoDB or Redis. Source navigation returns through the same workspace boundaries as ordinary requests.

**Delivery.** Redis carries durable jobs and lightweight live invalidation messages. Those messages contain a topic and tenant identifier. Each API instance checks the connected membership and session, then emits a topic. RTK Query refetches authoritative REST data. Time-based polling covers disconnects and reconnect gaps.

**Investigation measurements.** The worker records first start, finishing time and attempts on the investigation. The bounded evaluation query aggregates available timing, terminal failure categories and reported usage by configuration, provider and model within the workspace. Historical fixture results stay separate from live operational measurements.

**Dashboard reads.** Express aggregates active incident counts by severity and joins recent investigation metadata to a tenant-scoped incident. The API returns titles, services, dates and states for the feed. The report and its evidence stay on their existing scoped routes.

**Signals.** The API exports aggregate process and request metrics on a private interface. FastAPI publishes investigation duration and outcomes. A preloaded Node OpenTelemetry SDK instruments HTTP and exports OTLP traces when configured. Product telemetry and platform health are separate data paths. [Collector configuration](https://opentelemetry.io/docs/collector/configuration/)

**Reliability.** Scoped indexed request aggregation calculates budget consumption and both short and long burn windows from stored measurements. Scheduled jobs use a unique open episode and deduplicated notices. Objective revisions establish a new observation cutoff. [Reliability](RELIABILITY.md)

**Adaptive latency.** The existing detector optionally compares observed p95 with a robust history of prior windows. It freezes the comparison during an active incident and honors existing cooldown, grouping and notification behavior. The fixed detector remains the default.

**Trace and Impact.** The SDK preserves W3C parent identities across requests. Trace retrieval reads capped spans and linked log records. Impact walks declared and observed relationships separately in a scoped, bounded graph and confirms health independently. Investigation tools can read that scoped result. [Tracing](TRACING.md)

**OTLP HTTP JSON.** Express resolves registered trace resources under an application credential, translates them to shared span records and publishes them through the telemetry queue. Request size, timestamp ranges and tenant checks apply before enqueueing.

**Change, Resolve and Replay.** Deployments compare fixed before and after observation windows. In demo workspaces, Resolve stores the proposed parameters, preflight, bound approval and bounded worker results. Replay merges scoped lifecycle, release, request, investigation and action records using timestamp and stable IDs. A single forward scan reconstructs each cursor state. Existing incident status rows are used when a historical transition is recoverable from the stored detail. Missing history stays unavailable.
