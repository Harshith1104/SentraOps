# Interview preparation

**How do you ground a multi-service report?** Start with the actual incident window and derive a small dependency neighborhood. Fetch scoped logs from degraded dependencies and correlated trace participants. Each of up to two attributed services gets an independent selection with a shared deadline. The merge preserves one leading source per service and the verifier uses server-side excerpts. This adds a model call on qualifying incidents, so evaluate latency alongside complete multi-fault coverage.

**Why use a median and median absolute deviation?** A fixed threshold reacts to absolute latency. An adaptive rule detects meaningful changes in a service that is normally fast. Historical p95 buckets set the baseline, the deviation floor controls tiny noise, and freezing the reference during an incident prevents the fault from immediately becoming the baseline.

Use the [delivery report](FINAL_DELIVERY_REPORT.md) to quote measured integration, browser, queue and inference outcomes. The architecture discussion is strongest when it follows one verified signal from its scoped SDK credential through MongoDB, rule evaluation, read-only evidence gathering, engineer approval and the archived resolution.

**Why MERN and TypeScript?** React can represent filter, chart and workflow state without coupling to the API. Express makes route validation and per-request scope explicit. TypeScript and Zod share contracts between ingress, job handling, UI, and SDK while retaining runtime validation.

**Why MongoDB?** Operational event shapes vary by signal type, and documents fit evolving incident and AI report schemas. Compound indexes recover ownership and time ordering. Partial unique indexes express incident and investigation invariants. Standalone local MongoDB keeps the demo easy to run. Transactions are a natural extension for audited multi-collection changes in a replica set.

**Why Redis and BullMQ?** Telemetry acceptance and AI analysis have different latency needs. BullMQ gives bounded retry, deduplicated job identifiers, scheduling and queue visibility. Redis Pub/Sub distributes remote invalidation topics. MongoDB remains authoritative when browsers reconnect.

**How does tenancy work?** The API resolves identity from the JWT and session, then loads membership from the route organization. Queries carry `orgId`, and resource parents are checked on writes. Ingestion keys derive tenant and application scope from a stored hash. Workers and the WebSocket delivery path recheck scope.

**How are incidents created?** Telemetry is deduplicated, heartbeats advance atomically, and rules look at a rolling time window and minimum samples. A partial unique index guards one active service/rule pair. Recovery records a signal. An engineer decides when to resolve.

**How does the assistant attach evidence?** A fixed investigation plan reads logs, metrics, traces, runbooks, releases, service state and resolved incidents. MongoDB text search is the local retrieval baseline, with optional Atlas vector search. The provider returns typed source IDs, checked against actual tool results before reports reach the browser.

**What limits hallucinations?** The agent uses bounded context, a structured contract and explicit abstention. A report needs direct observed evidence to reach investigated status. Citation validation checks record identity. Human reviewers assess whether the evidence supports the inference.

**How do you explain operational risk?** Follow a failing inventory request in a two-service trace, show the declared checkout and gateway dependents, then compare error rates around a recorded deployment. Explain which facts are observed and which conclusions are hypotheses. Use an objective’s explicit window and sample count to explain the error budget.

**What makes supervised recovery safe?** Use an approved demo run to explain persisted parameters and expiry, role rechecks, a unique execution slot, a fixed worker action and verification of the stored observations. Replay shows the approval and result from those records with read-only controls.

**How do failures and scale change the design?** Retry idempotent async jobs with capped exponential backoff. Move expensive window aggregates to precomputed rollups as volume grows. Shard detection by service, meter ingestion by tenant, and add durable outboxes for database-to-queue transitions. Improve reliability with monitored backups, load-tested worker settings, and staged deployments behind TLS. [System design](SYSTEM_DESIGN.md) · [Security](SECURITY.md) · [AWS](DEPLOYMENT.md)

**What did the final performance investigation show?** A capped tenant/kind/time index scan examined 10,000 matching documents in 17 ms inside MongoDB in the captured plan. Dashboard p95 during two local Ollama runs ranged from 59.79 to 102.61 ms. Dedicated BullMQ concurrency allowed ingestion and detection to continue, while GPU and CPU sampling showed shared-host inference activity. The workload did not isolate a causal latency regression that justified changing freshness or query semantics. [Measured performance](PERFORMANCE_OPTIMIZATION_REPORT.md)
