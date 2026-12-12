# SentraOps

**An incident response workspace that connects telemetry to engineer-approved recovery.**

Follow a failed request from live telemetry to a trace waterfall, dependency impact, and a cited AI investigation. The Demo Lab runs the same workflow against an isolated, simulated commerce platform.

[Run locally](#run-locally) · [Demo walkthrough](docs/DEMO_GUIDE.md) · [Technical interview guide](docs/INTERVIEW_PREPARATION.md)

![SentraOps Overview showing simulated commerce telemetry, request health, and incident activity](docs/screenshots/overview-1440.png)

[Investigation workspace](docs/screenshots/release/investigation-1440.png) · [Guided Demo Lab](docs/screenshots/expansion/guided-demo-1440.png) · [Mobile dashboard](docs/screenshots/overview-390.png)

## From failure to recovery

1. Select **Explore live demo**, then trigger **Database timeout** in **Demo Lab**. The worker evaluates stored telemetry and opens an incident.
2. Follow the guided walkthrough to a failed trace and its correlated logs. **Potential blast radius** shows direct and transitive dependents alongside observed failures.
3. Run an investigation and inspect its telemetry and runbook citations. Approve the fixed simulated recovery, verify healthy requests, and replay the recorded resolution.

## Architecture

```mermaid
flowchart LR
    SDK["Telemetry SDK / OTLP HTTP JSON"] --> API["Express API"]
    UI["React workspace"] <-->|REST and Socket.IO| API
    API <--> Mongo["MongoDB"]
    API <--> Redis["Redis / BullMQ"]
    Redis <--> Worker["Node operations and investigation workers"]
    Worker <--> Mongo
    Worker --> AI["FastAPI evidence analysis"]
    API --> AI
    AI -. opt-in inference .-> Model["Configured model provider"]
```

- **MERN and TypeScript.** React, Redux Toolkit, Vite and Recharts power the workspace. Express, Mongoose and shared Zod contracts cover the API, worker and telemetry SDK. Workspace scope is checked across queries, jobs and Socket.IO delivery.
- **Operational processing.** Redis and BullMQ separate telemetry processing and detection from investigation. Stored traces, service topology, rolling indicators and deployment comparisons give engineers several ways to inspect an incident.
- **Grounded investigations.** The worker gathers bounded evidence through read-only tools. FastAPI validates cited sources against the supplied evidence. Local retrieval supports MongoDB text search, with MiniLM semantic ranking evaluated separately and Atlas optional. The demo uses a credential-free deterministic provider.
- **Deployment.** Docker Compose packages the app and private data services. GitHub Actions validates the release, including the ARM64 demo profile.

## Verified results

| Check                            | Result and scope                                                                                                                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Release verification             | 98 automated tests, all three CI jobs passed, and zero axe violations across 16 sampled views. ARM64 guest isolation, restart persistence and backup restoration passed in CI.                                                       |
| Latest matched local performance | Dashboard p95 of **29.15–33.07 ms** at 800 observations and **53.96–71.85 ms** at 10,000. Each compiled loopback run used eight dashboard readers, four ingest clients and 120 dashboard requests.                                   |
| Historical scale run             | Stored **100,000 simulated observations** with zero enqueue or read errors. Dashboard p95 was **119.12 ms** on that workload.                                                                                                        |
| Simulated AI evaluations         | Local Ollama hybrid passed **20/20** frozen supplied-evidence cases on the first pass and **5/5** fresh persisted holdout cases with **7/7** labelled mechanisms. The credential-free deterministic suite passed **5/5** separately. |
| Semantic retrieval               | Local MiniLM achieved **0.96 Recall@4** across 25 labelled queries, compared with **0.60** for lexical retrieval on the same fixture.                                                                                                |

[Verified release CI](https://github.com/Harshith1104/SentraOps/actions/runs/48990968588) · [Performance workloads and excluded rate-limited repeat](docs/PERFORMANCE_OPTIMIZATION_REPORT.md) · [AI fixtures and scoring](docs/AI_EVALUATION_RESULTS.md)

## Run locally

For the Windows startup scripts, install Node.js 24, Python 3.10 or newer, and Ubuntu 22.04 in WSL for the local MongoDB and Redis services. Run these commands from the repository root.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start.ps1
```

With Docker and Compose, use `docker compose up --build --wait`. Open [http://127.0.0.1:5173](http://127.0.0.1:5173) and select **Explore live demo**. [Local Compose details](docs/DEPLOYMENT.md#local-compose)

**Public deployment status.** Render Free and Atlas M0 are provisioned in Singapore. The compact profile passed queue-loss recovery in CI. Public HTTPS awaits the Render network allowlists and hosted acceptance. [Compact deployment](docs/DEPLOYMENT.md#compact-on-demand-demo-candidate) · [OCI activation](docs/DEPLOYMENT.md#hyderabad-cli-provisioning)

[System design](docs/SYSTEM_DESIGN.md) · [Security and tenancy](docs/SECURITY.md) · [Distributed tracing](docs/TRACING.md) · [AI engineering](docs/AI_ENGINEERING.md) · [Known limits](docs/KNOWN_ISSUES.md)
