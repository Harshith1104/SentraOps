# SentraOps

**Incident response with evidence.**

SentraOps connects a failing request to its telemetry, service dependencies, cited AI findings, and engineer-approved recovery. The isolated Demo Lab runs those product paths with a simulated commerce platform and a credential-free investigation provider.

[Run locally](#run-locally) · [Demo walkthrough](docs/DEMO_GUIDE.md) · [Engineering results](docs/FINAL_DELIVERY_REPORT.md) · [Known limitations](docs/KNOWN_ISSUES.md)

**Public deployment** is blocked by OCI Ampere A1 capacity in Hyderabad AD-1. The dedicated network is in place and the ARM64 deployment profile has passed CI. [Deployment status and resume commands](docs/DEPLOYMENT.md#hyderabad-cli-provisioning)

![SentraOps overview with simulated service telemetry](docs/screenshots/overview-1440.png)

[Investigation workspace](docs/screenshots/investigation-1440.png) · [Guided Demo Lab](docs/screenshots/expansion/guided-demo-1440.png) · [Mobile overview](docs/screenshots/overview-390.png)

The recruiter walkthrough starts with **Explore live demo**. In Demo Lab, trigger **Database timeout**, then follow the stored incident through its request waterfall, potential blast radius, cited investigation, approved recovery, and replay. [Step-by-step demo](docs/DEMO_GUIDE.md)

## Capabilities

- JWT sessions with rotating refresh cookies, workspace invitations, server-side roles, scoped ingestion keys, and audit history.
- Batched logs, request metrics, heartbeats, resource samples, trace spans, deployments, real-time updates, and filtered observability charts.
- Configurable monitoring rules, automatic incident grouping, investigation timelines, engineer review, and Markdown or JSON postmortems.
- **Reliability** calculates availability and latency objectives, remaining error budgets and multi-window burn alerts from recorded requests.
- **Trace** opens a recorded request waterfall and correlated logs. **Impact** shows direct and transitive dependents and separates potential blast radius from independently observed failures.
- The trace intake accepts scoped OpenTelemetry HTTP/JSON exporters. An optional adaptive latency rule detects changes relative to a service's own recent history.
- **Change** compares request health before and after a recorded release. **Resolve** verifies a human-approved demo recovery. **Replay** reconstructs the incident timeline at the selected event.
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
| `apps/api`                        | Express 5, Mongoose 9, Zod, REST, Socket.IO, OpenAPI and Prometheus                         |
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
docker compose --profile sample up --build --wait
docker compose ps
docker compose logs -f api worker ai
docker compose down
```

Open [SentraOps](http://127.0.0.1:5173) and [the API documentation](http://127.0.0.1:5173/api/docs/). Complex components share the internal Compose network. MongoDB and Redis bind to host loopback for local tooling.

GitHub Actions verified the containerized workflow, Redis reconnect, restart persistence, and backup restoration. [CI runs](https://github.com/Harshith1104/SentraOps/actions) · [Hosted deployment](docs/DEPLOYMENT.md)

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
2. Record an `inventory-db` deployment. In **Demo Lab**, trigger **Database timeout**.
3. Open the deployment comparison, the inventory objective in **Reliability**, and a recorded request in **Traces**.
4. From the incident, open **Potential blast radius**, then acknowledge the incident and run an investigation. Inspect its evidence and review the report.
5. In **Demo remediation**, propose, validate and approve the isolated recovery. After healthy requests are verified, record a resolution and use **Replay** to inspect the recorded sequence.
6. Check **Analytics**, **Audit Logs** and the incident postmortem.

[Detailed demo](docs/DEMO_GUIDE.md) · [Reliability](docs/screenshots/expansion/reliability-1440.png) · [Traces](docs/screenshots/expansion/trace-1440.png) · [Impact](docs/screenshots/expansion/impact-1440.png) · [Release comparison](docs/screenshots/expansion/deployment-impact-1440.png) · [Recovery](docs/screenshots/expansion/remediation-1440.png) · [Light mobile replay](docs/screenshots/expansion/replay-light-390.png)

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

Use `.venv/bin/python` on macOS or Linux. Two compiled loopback passes measured dashboard p95 at 49.82–55.74 ms for 800 observations and 68.77–77.89 ms for 10,000, with all observations stored and zero HTTP errors. The final landing transferred 122,252 encoded JavaScript bytes. [Verification details](docs/TESTING.md) · [Measured performance](docs/PERFORMANCE_OPTIMIZATION_REPORT.md) · [AI configuration and evaluation](docs/AI_ENGINEERING.md)

The release gate passed 96 automated tests and a separate 5/5 deterministic evaluation. The Ollama hybrid passed 19/20 on the frozen supplied-evidence fixture. The case affected by an HTTP provider failure passed a separate retry. The fresh persisted evaluation passed 9/12 and identified 14/16 labelled mechanisms from stored telemetry. Local MiniLM scored 0.96 Recall@4 over 25 labelled queries. [Evaluation and commands](docs/AI_EVALUATION_RESULTS.md) · [Evaluation dashboard](docs/screenshots/expansion/ai-service-benchmarks-1440.png) · [Release verification](docs/FINAL_DELIVERY_REPORT.md)

The zero-cost demo profile runs on one OCI Always Free ARM64 VM with private MongoDB and Redis, deterministic analysis and Caddy HTTPS. CI has verified the ARM64 build, isolated guest sessions and backup restoration. Public activation awaits an authorized VM and hostname. [Zero-cost deployment](docs/DEPLOYMENT.md#zero-cost-public-demo)

[Landing page](docs/screenshots/landing-1440.png) · [Incident investigation](docs/screenshots/investigation-1440.png) · [Guided walkthrough](docs/screenshots/expansion/guided-demo-1440.png) · [Light mobile replay](docs/screenshots/expansion/replay-light-390.png) · [Portfolio and interview scripts](docs/INTERVIEW_PREPARATION.md#portfolio-description)

## Engineering notes

- The dashboard uses a bounded recent sample and labels that cap when reached. Availability is the non-5xx share of observed HTTP responses. It excludes periods with zero observations.
- Tenant membership is checked at REST entry points, during Socket.IO delivery, and throughout background investigation. Workspace owners and administrators authorize the fixed sample recovery. [Security design](docs/SECURITY.md)
- The default demo uses deterministic evidence analysis. Live providers, Atlas, SMTP, and GitHub OAuth need external configuration. [Implementation and verification status](docs/IMPLEMENTATION_STATUS.md)
- The AWS deployment guide covers ECS, TLS, private networking, secrets, monitoring, backups, and cost. The next scaling steps are rollups, transactional outbox delivery, provisioned integration tests, and larger AI evaluation sets. [Deployment](docs/DEPLOYMENT.md) · [System design](docs/SYSTEM_DESIGN.md)
