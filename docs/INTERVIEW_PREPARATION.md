# Interview preparation

## Portfolio description

SentraOps is a multi-tenant MERN observability and incident response workspace. It follows a failing request through live telemetry, distributed traces, dependency impact, and an evidence-grounded AI investigation. An isolated Demo Lab lets engineers approve a simulated recovery and replay the incident from stored records.

## Résumé bullets

- Built a MERN observability workspace with scoped OpenTelemetry ingestion, Redis/BullMQ processing, Socket.IO updates, distributed trace waterfalls, and graph-based incident impact analysis.
- Implemented tenant-scoped, read-only investigation tools, citation validation, and semantic retrieval. Recorded 20/20 first-pass results on a frozen simulated fixture, 5/5 on a fresh persisted holdout, and MiniLM Recall@4 of 0.96 across 25 labelled queries.
- Packaged the app in Docker Compose and verified ARM64 guest isolation, restart persistence, and backup restoration in GitHub Actions. Measured dashboard p95 of 53.96–71.85 ms in matched local 10,000-observation workloads.

## 90-second recruiter demonstration

| Time      | On screen                                                                     | Say                                                                                                                                                               |
| --------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:15 | Landing → **Explore live demo** → **Overview**                                | “SentraOps helps an engineer move from a failing request to its evidence and a recorded recovery. This workspace runs on simulated commerce traffic.”             |
| 0:15–0:35 | **Demo Lab** → **Trigger database timeout** → **Guided incident walkthrough** | “The worker stores the faulty requests and detects an inventory database incident. Here’s the failing span and its correlated log.”                               |
| 0:35–0:55 | **Potential blast radius** → **Investigation** → **Evidence**                 | “The dependency graph identifies services that could be affected. The investigation cites the stored records it used. I can open a source to validate the claim.” |
| 0:55–1:15 | **Demo remediation** → verified healthy requests → **Replay**                 | “The fixed recovery action requires approval. Once healthy requests are stored, replay shows the approval, action, and resolution.”                               |
| 1:15–1:30 | README verification results                                                   | “The release passed 98 tests and verified restart persistence and backup restoration on ARM64 in CI.”                                                             |

Prepare an isolated session with a completed investigation and a second session with a recorded recovery. Use those screens while a fresh fault or recovery is still processing. [Demo walkthrough](DEMO_GUIDE.md)

## Five-minute technical explanation

1. **0:00–1:00 · Ingest and process.** Follow one scoped SDK batch into Express. Shared contracts validate its shape, the ingestion key resolves workspace and application ownership, and BullMQ queues the write path. MongoDB stores the observations. Socket.IO updates the React workspace.
2. **1:00–2:00 · Detect and correlate.** Show the rolling database rule, its minimum samples and the active incident. Open the failing trace and compare the observed span failure with direct and transitive dependents in the service graph. Briefly show the reliability objective or deployment comparison.
3. **2:00–3:00 · Ground the investigation.** Show the incident window and evidence inspector. Explain the read-only tools, service-attributed evidence, bounded follow-up, citation validation and abstention. Contrast the 20/20 frozen supplied-evidence run with the 5/5 fresh holdout that exercised persisted telemetry. Cite the separate 25-query retrieval fixture.
4. **3:00–4:00 · Recover with approval.** Explain authorization at approval and execution, the fixed simulated action, duplicate prevention, and verification of newly stored healthy requests. Use replay to tie the actor, action and outcome to the recorded incident.
5. **4:00–5:00 · Verify the release.** Explain the separation of operations and analysis queues, tenant scoping across process boundaries, and the ARM64 restore drill. Quote the measured local 10,000-observation dashboard p95 of 53.96–71.85 ms with eight readers and four ingest clients. Public performance remains unmeasured.

## Ten technical interview questions

1. **Why MERN and shared TypeScript contracts?** React keeps interactive filtering and workflow state on the client. Express validates requests and authorization at the boundary. MongoDB stores different telemetry and incident shapes, with compound indexes for scoped time-window reads. Zod gives the SDK, API and workers runtime validation alongside shared TypeScript types.
2. **How does ingestion become real-time?** The scoped SDK or OTLP HTTP/JSON endpoint submits telemetry, BullMQ processes batches and MongoDB persists them. Socket.IO sends tenant-scoped updates so clients can refresh from the source of truth. Separating the queues lets operational jobs continue while investigations run.
3. **How are distributed traces reconstructed?** Trace IDs correlate a request across services, and parent span IDs reconstruct the waterfall. Timing, status and correlated observations show what actually happened on the recorded request path.
4. **What triggers and closes an incident?** A worker evaluates configured rules over a rolling window and enforces minimum samples. A partial unique index guards the active incident for a service and rule. Recovery can record a healthy signal, and an engineer records resolution.
5. **How do you calculate impact?** Traverse the dependency graph toward direct and transitive dependents, tracking visited nodes to handle cycles. The graph gives potential exposure. Recorded trace and request outcomes supply independent evidence of observed failures.
6. **What does semantic retrieval add?** Embeddings can match paraphrases of a runbook or operational symptom. In a 25-query fixture, MiniLM Recall@4 reached 0.96 and lexical reached 0.60. The default demo remains credential-free, and Atlas Vector Search is opt-in.
7. **How do you keep AI claims grounded?** Read-only tools supply scoped telemetry and runbook evidence with stable references. The verifier checks references against the supplied records and the analysis can abstain when mechanism evidence is insufficient. Exact citations establish provenance, while labelled evaluations and human review assess diagnostic correctness.
8. **How is tenancy enforced across workers and sockets?** REST resolves membership before accessing the workspace. Database queries carry `orgId`, hashed ingestion keys derive scope server-side, and background jobs and Socket.IO delivery enforce workspace access.
9. **How did you verify performance?** Use matched compiled local runs with fresh workspaces, fixed load and recorded storage and HTTP outcomes. The final 10,000-observation p95 ranged from 53.96 to 71.85 ms. The earlier 100,000-observation run is a separate scale reference.
10. **What does the deployment evidence establish?** GitHub Actions exercised the ARM64 Compose profile, private datastores, isolated guests, secure cookie flags, restart persistence and a restore into a separate namespace. Independent HTTPS and WebSocket acceptance await a public VM.

[System design](SYSTEM_DESIGN.md) · [Trace model](TRACING.md) · [Security](SECURITY.md) · [AI evaluation](AI_EVALUATION_RESULTS.md) · [Performance](PERFORMANCE_OPTIMIZATION_REPORT.md) · [Deployment](DEPLOYMENT.md)
