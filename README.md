# SentraOps

**Detect. Diagnose. Resolve.**

SentraOps is a multi-tenant observability and incident management platform. Teams collect telemetry, detect threshold breaches, investigate incidents against workspace evidence, and publish a postmortem. The local demo runs the same ingestion, queue, investigation, and reporting paths with a simulated commerce platform.

Sentra Command is the workspace for monitoring, triage and incident response. [See the workflow and before-and-after captures](docs/REDESIGN_REPORT.md)

SentraOps brings telemetry, incident ownership, and the evidence used to make response decisions into the same workspace. See the [delivery report](docs/FINAL_DELIVERY_REPORT.md), [requirements audit](docs/REQUIREMENTS_AUDIT.md), and [known issues](docs/KNOWN_ISSUES.md) for the verified release scope.

![SentraOps overview with simulated service telemetry](docs/screenshots/overview-1440.png)

## Capabilities

- JWT sessions with rotating refresh cookies, workspace invitations, server-side roles, scoped ingestion keys, and audit history.
- Batched logs, request metrics, heartbeats, resource samples, trace IDs, deployments, real-time updates, and filtered observability charts.
- Configurable monitoring rules, automatic incident grouping, investigation timelines, engineer review, and Markdown or JSON postmortems.
- Eight read-only investigation tools with citation validation. The assistant retrieves tenant-owned telemetry, incidents, deployments, and runbooks.
- Versioned Markdown, text, and text-based PDF knowledge sources. Local full-text retrieval works with regular MongoDB. Atlas Vector Search is optional.
- Application details link registered services and scoped observability. The overview surfaces active incident severity and recent investigation activity.
- Optional GitHub OAuth, signed GitHub webhooks, SMTP password reset, OpenAI-compatible/Gemini/Ollama providers, and a Compose monitoring profile.

## Architecture

```mermaid
flowchart LR
    Browser["React workspace"] <--> API["Express API and Socket.IO"]
    Sample["Service and telemetry SDK"] --> API
    API <--> Mongo["MongoDB"]
    API <--> Queue["Redis and BullMQ"]
    Worker["Node worker"] <--> Queue
    Worker <--> Mongo
    Worker --> AI["FastAPI evidence analysis"]
    API --> AI
    AI -. configured .-> Provider["Model provider"]
    API -. OTLP and metrics .-> Observability["Collector, Prometheus, Grafana"]
```

| Path                              | Responsibility                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| `apps/web`                        | React 19, Vite 7, Redux Toolkit and RTK Query, Tailwind, Recharts                           |
| `apps/api`                        | Express 5, Mongoose 8, Zod, REST, Socket.IO, OpenAPI and Prometheus                         |
| `apps/worker`                     | BullMQ 5 jobs, scheduled detection, indexing, notifications and investigations              |
| `apps/ai-service`                 | FastAPI, Pydantic, deterministic analysis, provider adapters, PDF extraction and embeddings |
| `packages`                        | Shared contracts, environment configuration, Node telemetry SDK                             |
| `demo/sample-application`         | Synthetic scenarios and an optional standalone sample HTTP service                          |
| `infrastructure`, `tests`, `docs` | Containers, monitoring, test suites, evaluation and architecture documentation              |

## Run locally

Use Node.js 24 LTS, Python 3.10 or later, MongoDB 8.0, and Redis 7.4. Python 3.11 or later is required by the isolated audit tool. The verified Windows run used Node 24, Python 3.10 for the application, Python 3.14 for the audit, and MongoDB and Redis in Ubuntu 22.04 WSL. [Vite guide](https://v7.vite.dev/guide/) [BullMQ quick start](https://docs.bullmq.io/quick-start)

### Windows PowerShell

Run from the repository root. With empty defaults, the startup script starts the built app in production mode on loopback and enables the isolated demo.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start.ps1
```

Open [SentraOps](http://127.0.0.1:5173). Add `-Sample` to start the standalone sample service on port 4100. The launcher starts the WSL data services when either default local port is unavailable. If you provide MongoDB and Redis yourself, pass `-SkipData` and set `MONGO_URL` and `REDIS_URL` as needed.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/verify.ps1 -Performance
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/stop.ps1
```

The WSL bootstrap needs Ubuntu 22.04 x86-64 and its normal Windows localhost forwarding. Install the distro with `wsl --install -d Ubuntu-22.04` if needed. Install `curl`, `tar` and `build-essential` inside Ubuntu for the first download and Redis build. With Docker available, `docker compose up -d mongo redis` is the other data-service setup.

### Docker Compose

```sh
docker compose up --build -d
docker compose ps
docker compose logs -f api worker ai
docker compose down
```

Open [SentraOps](http://127.0.0.1:5173) and [the API documentation](http://127.0.0.1:5173/api/docs/). Complex components share the internal Compose network. MongoDB and Redis bind to host loopback for local tooling.

To enable optional metrics, traces, and the sample HTTP service:

```sh
COMPOSE_OTEL_TRACES_ENDPOINT=http://otel:4318/v1/traces docker compose --profile monitoring --profile sample up --build -d
```

PowerShell:

```powershell
$env:COMPOSE_OTEL_TRACES_ENDPOINT = 'http://otel:4318/v1/traces'
docker compose --profile monitoring --profile sample up --build -d
```

### Native development with hot reload

Start MongoDB and Redis first. On Windows, run `npm.cmd run dev` after setup while the managed stack is stopped. On any platform with built artifacts, `npm start` runs the compiled processes and the local Vite preview.

On macOS or Linux with MongoDB and Redis already running:

```sh
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install pip==26.3 setuptools==84.2.1
.venv/bin/python -m pip install -r apps/ai-service/requirements.txt
npm run dev
```

| Interface                         | Native development                | Compose                                      |
| --------------------------------- | --------------------------------- | -------------------------------------------- |
| Workspace                         | `http://127.0.0.1:5173`           | `http://127.0.0.1:5173`                      |
| REST and Swagger                  | `http://127.0.0.1:4000/api/docs/` | `http://127.0.0.1:5173/api/docs/`            |
| API readiness                     | `http://127.0.0.1:4000/ready`     | Internal port 4000                           |
| Worker readiness                  | `http://127.0.0.1:4001/ready`     | Internal port 4001                           |
| FastAPI health                    | `http://127.0.0.1:8000/health`    | Internal port 8000                           |
| MongoDB and Redis                 | `27017`, `6379`                   | `27017`, `6379` on loopback                  |
| Sample, OTLP, Prometheus, Grafana | Optional                          | `4100`, `4318`, `9090`, `3000` with profiles |

Local defaults enable the demo and deterministic evidence analysis. Use [.env.example](.env.example) to identify overrides. When creating `.env`, replace the placeholder secrets with independent random values. Use a stable `JWT_SECRET` for a deployment and for ongoing GitHub webhook connections. The Windows launcher generates session and AI secrets for the current run when they are omitted. See the [deployment guide](docs/DEPLOYMENT.md) for external-provider settings.

## Demo walkthrough

1. Select **Explore live demo** and wait for live telemetry on **Overview**.
2. Open **Demo Lab**, then trigger **Database timeout**.
3. Open **Incidents** and select the database incident for `inventory-db`. Acknowledge it and run an investigation.
4. Review the hypothesis, tool activity, and source links. Approve or reject the report.
5. In **Demo Lab**, select `inventory-db` and send healthy samples. Return to the incident, record a resolution, then open **Analytics**.
6. Export the postmortem or inspect **Audit Logs** in the sidebar.

[Detailed demo guide](docs/DEMO_GUIDE.md) · [Desktop investigation](docs/screenshots/investigation-1440.png) · [Light mode](docs/screenshots/overview-light-1440.png) · [Mobile](docs/screenshots/overview-390.png)

## Verification

Run the live stack in one terminal before integration, browser, and load tests.

```sh
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
npm run test:integration
npx playwright install chromium
npm run e2e
npm run performance
```

For evaluation on PowerShell:

```powershell
.venv/Scripts/python.exe -m pytest apps/ai-service/tests -q
.venv/Scripts/python.exe tests/ai-evaluation/evaluate.py --mode deterministic
```

Use `.venv/bin/python` on macOS or Linux. [Verification details](docs/TESTING.md) · [Measured performance](docs/PERFORMANCE.md) · [AI configuration and evaluation](docs/AI_ENGINEERING.md)

The 8 December release verification adds resumable synthetic evaluation and an evidence-verified live hybrid path. Open **AI Investigations** to see recorded benchmark results alongside workspace activity. [Evaluation comparison and commands](docs/AI_EVALUATION_RESULTS.md) · [AI queue and load measurements](docs/AI_OPTIMIZATION_REPORT.md) · [Release verification](docs/FINAL_DELIVERY_REPORT.md)

## Engineering notes

- The dashboard uses a bounded recent sample and labels that cap when reached. Availability is the non-5xx share of observed HTTP responses. It excludes periods with zero observations.
- Tenant membership is checked at REST entry points, during Socket.IO delivery, and throughout background investigation. Engineers approve reports in the workspace. Mitigation remains an engineering action. [Security design](docs/SECURITY.md)
- The default demo uses deterministic evidence analysis. Live providers, Atlas, SMTP, and GitHub OAuth need external configuration. [Implementation and verification status](docs/IMPLEMENTATION_STATUS.md)
- The AWS deployment guide covers ECS, TLS, private networking, secrets, monitoring, backups, and cost. The next scaling steps are rollups, transactional outbox delivery, provisioned integration tests, and larger AI evaluation sets. [Deployment](docs/DEPLOYMENT.md) · [System design](docs/SYSTEM_DESIGN.md)
