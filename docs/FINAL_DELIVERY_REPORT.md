# SentraOps final delivery report

## Deployment and verification checkpoint · 13 December 2026

- **Cloud.** The compact profile keeps SPA, WebSockets, operations and deterministic AI on one Render service. Render validated its Free Blueprint. Atlas inventory was empty. Aiven Free accepted the isolated BullMQ probe over TLS with `noeviction`. Its snapshot-based recovery can lose recent queue writes. Billing confirmation and a durable queue path remain required. There is no verified public URL. [Deployment and exact resume gates](DEPLOYMENT.md#compact-on-demand-demo-candidate)
- **Application.** The 98-test local gate passed. Chromium, Firefox and WebKit completed the simulated recruiter workflow, and axe reported zero violations in 16 sampled views with no uncaught page errors. Reviewed the rendered landing, Overview, investigation, Guided Demo Lab and topology. Kept the existing UI and detector. [Screenshots](../README.md#from-failure-to-recovery)
- **AI and performance.** The replay passed 5/5 persisted Ollama cases with 7/7 labelled mechanisms. MiniLM scored 0.96 Recall@4 and deterministic passed 5/5. The local cold Chromium landing still transferred 122,399 encoded JavaScript bytes. The matched dashboard benchmarks below remain the scale reference. [Evaluations](AI_EVALUATION_RESULTS.md) · [Performance](PERFORMANCE_OPTIMIZATION_REPORT.md)

## Final release · 12 December 2026

- **Cloud.** OCI confirmed the tenancy, home region, shape and unused Always Free allocations. The dedicated public subnet permits only the authorized SSH address and public HTTP and HTTPS. All three initial A1 launch attempts and the final bounded recheck returned insufficient host capacity. The last inventory showed zero instances, volumes and public IPs. OCI's usage API showed zero cost entries at query time. Public HTTPS and hosted acceptance remain blocked. [Deployment](DEPLOYMENT.md#hyderabad-cli-provisioning)
- **AI.** The local Ollama release passed 5/5 matched development cases, up from 2/5 at `846138f`, and found 11/11 mechanisms. The independent fresh holdout passed 5/5 with 7/7 mechanisms and 5/5 valid citations and structures. The separate supplied-evidence regression passed 20/20 first pass, and the deterministic public provider passed 5/5. The three-service path and optional MiniLM retrieval remain available. [Evaluation](AI_EVALUATION_RESULTS.md)
- **Product.** The landing page presents the actual simulated dashboard with links to measured engineering work. The dashboard prioritizes active incidents, the investigation identifies how each report ran and what was verified, and Demo Lab highlights the next step from stored data. Trace offsets, error-budget percentages and observed versus potential impact are explicit. [Landing](screenshots/landing-1440.png) · [Investigation](screenshots/investigation-1440.png) · [Guided Demo Lab](screenshots/expansion/guided-demo-1440.png)
- **Release gate.** Passed 98 automated tests across 38 unit, 15 integration, 8 Chromium and 37 Python tests. Firefox and WebKit passed the complete recruiter workflow. Axe found zero violations in 16 sampled views with zero uncaught page errors. Lint, formatting, type checking, builds and three Compose configurations passed. npm and Python dependency audits reported zero known vulnerabilities. An earlier full Chromium run had a local signup startup timeout. The final full run passed all eight tests. [Test commands](TESTING.md) · [CI runs](https://github.com/Harshith1104/SentraOps/actions)
- **Performance.** The release dashboard measured 29.15–33.07 ms p95 at 800 observations and 53.96–71.85 ms at 10,000, with every observation stored in the matched runs. Cold desktop landing JavaScript transferred 122,399 encoded bytes. The existing adaptive detector found all eight faults and made six false alerts in 32 normal windows. Confirmation found seven faults with the same six false alerts. The release retains the existing detector and dashboard query. [Performance results](PERFORMANCE_OPTIMIZATION_REPORT.md)

## Hyderabad release checkpoint · 12 December 2026

- **Cloud.** OCI CLI 3.98.0 is installed and the official browser authentication flow was initiated. SentraOps has a locally managed SSH key and a read-only inventory followed by a guarded Hyderabad A1 apply. Account sign-in is needed to check live capacity and finish deploying. No resources were provisioned in this session. [Deployment](DEPLOYMENT.md#hyderabad-cli-provisioning)
- **AI.** Bounded independent review supports three attributed services and one same-service follow-up. Reviewed development passed 6/6. The fresh persisted run passed 9/12 with 14/16 labelled mechanisms, all 12 citations valid, three correct abstentions, and one unsupported additional hypothesis. The frozen regression had one provider HTTP error in 20 attempts. The affected case passed a separate retry. [Evaluation](AI_EVALUATION_RESULTS.md)
- **Adaptive alerts.** A preceding-window confirmation candidate found one fewer fault than the existing detector and made the same number of false alerts on the frozen validation fixture. The existing detector remains the production policy. [Measures](PERFORMANCE_OPTIMIZATION_REPORT.md)
- **Workspace.** The investigation summary separates hypotheses, collected sources and verification. Evidence filtering and highlighted excerpts link back to stored records. The landing page still uses an actual workspace capture. [Demo guide](DEMO_GUIDE.md)
- **Performance.** Compiled Windows dashboard p95 ranged from 49.82–55.74 ms at 800 observations and 68.77–77.89 ms at 10,000 with inference idle. All observations persisted, with zero HTTP errors. Cold landing JavaScript transferred 122,252 bytes. [Measurements](PERFORMANCE_OPTIMIZATION_REPORT.md)
- **Release gate.** 96 automated tests passed across 38 unit, 15 integration, eight Chromium and 35 Python checks on Python 3.10.11. The flagship workflow also passed in Firefox and WebKit. Axe found zero violations across 14 views, including the investigation report and evidence dialog. The browser reported zero uncaught page errors. Lint, formatting, type checking, builds, Compose validation and deterministic evaluation passed. npm and Python dependency audits found zero known vulnerabilities. [Test commands](TESTING.md)

## Zero-cost release · 10 December 2026

- **Cloud.** Verified the single-host ARM64 Compose profile in GitHub Actions, including authenticated services, two concurrent isolated guests, restart and isolated backup restoration. There was no infrastructure or external inference spend. Public HTTPS verification awaits an eligible OCI Free Tier VM, a public hostname and operator-authorized SSH access. [Deployment](DEPLOYMENT.md) · [ARM verification](https://github.com/Harshith1104/SentraOps/actions/runs/48598443055)
- **AI.** Local semantic retrieval recorded 0.96 Recall@4 and 0.893 MRR@4 on 25 queries. Exact evidence verification and the new guard against instruction-bearing sources and bare HTTP outcomes preserved the frozen 20/20 benchmark. The reviewed compiled-pipeline replay passed 4/6 and matched 7/9 mechanisms from 9/9 retrieved, with 6/6 valid citations and zero unsupported findings under the rubric. [Evaluation](AI_EVALUATION_RESULTS.md)
- **Product.** The landing page links to GitHub and presents the incident workflow with an actual workspace capture. The Demo Lab guide follows the selected simulated fault through stored evidence, verified recovery, resolution and deep-linked replay. The existing investigation layout and operational modules remain the entry points. [Landing](screenshots/landing-1440.png) · [Guide](screenshots/expansion/guided-demo-1440.png) · [Mobile replay](screenshots/expansion/replay-light-390.png)
- **Browser coverage.** The complete Chromium suite passed in the compiled app. Firefox and WebKit passed the flagship workflow separately. Automated axe checks found zero violations in 12 sampled views, with no uncaught page errors. The HTTP loopback session is compatible with WebKit and the hosted profile continues to issue Secure cookies. [Security](SECURITY.md)
- **Release gate.** 94 automated tests passed across 38 unit, 15 integration, 8 Chromium and 33 Python tests. Lint, formatting, types, builds, Compose validation and deterministic evaluation passed. npm and Python audits found zero known vulnerabilities in the installed dependencies.
- **Performance.** Dashboard p95 was 23.06 ms at 800 and 66.97 ms at 10,000 observations, both idle with every observation stored and zero HTTP errors. Landing JavaScript transfer was 122,255 bytes. The expanded adaptive fixture detected 11/11 labelled faults with five false alerts, versus 3/11 and zero for fixed detection. [Measurements](PERFORMANCE_OPTIMIZATION_REPORT.md)

## Service-scoped release · 10 December 2026

- **Investigation.** Python 3.10.11 passed timeout and cleanup checks. The compiled local checkout completed and stored a live Ollama report in 8.255 s. The system rejected a duplicate investigation, stored separate simulated telemetry and detected its fault in 346 ms during inference. Cancelled jobs produced no persisted report. The corrected frozen baseline repeated 15/20. The same seven reviewed multi-fault examples improved from 2/7 complete to 7/7. A distinct 20-case synthetic holdout passed 20/20 with 10/10 complete multi-fault diagnoses, 5/5 appropriate abstentions, 20/20 valid citations and output shapes, and no provider errors, timeouts or fallbacks. [Evaluation](AI_EVALUATION_RESULTS.md)
- **Operational workspace.** Chromium walked through Reliability, Trace, Impact, Change, Investigation, Resolve and Replay with persisted demo records. The evaluation view shows measured diagnosis, abstention and evidence outcomes. The adaptive detector's controlled eight-window comparison found three fault windows versus one for the fixed rule, with zero false alerts for both. Lexical retrieval measured 1.00 Recall@4 and 0.75 MRR on four labelled queries. Live semantic retrieval needs a configured Atlas index and embedding endpoint. [Evaluation dashboard](screenshots/expansion/ai-service-benchmarks-1440.png) · [Performance](PERFORMANCE_OPTIMIZATION_REPORT.md)
- **Release gate.** 90 tests passed across 38 unit, 14 live integration, 8 Chromium and 30 Python checks. The separate deterministic evaluation passed 5/5. Lint, formatting, type checking and production builds passed. npm and Python audits found zero known vulnerabilities. Chromium covered both themes and five widths. Axe found zero violations in 11 sampled views, with no uncaught page errors. Firefox and WebKit were unavailable locally.
- **Deployment.** The compiled app and Swagger are available at `http://127.0.0.1:5173` and `http://127.0.0.1:5173/api/docs/`. Local Compose configuration validation and Linux CI container execution use the existing production definitions. Public activation needs an authorized Linux host, DNS and private datastore credentials. [Deployment and restore](DEPLOYMENT.md)

## Cloud and AI expansion · 10 December 2026

- **Cloud.** An always-on Linux host can run the existing Compose services behind Caddy. The preferred setup uses private MongoDB and Redis. Hosted resource and log limits are in Compose. CI verified a separate MongoDB backup restore, persisted worker results after restart, Redis reconnect and the production-mode demo restrictions. A public endpoint, DNS and TLS, private datastore credentials and operational ownership remain prerequisites. No billable infrastructure or provider was provisioned. [Deployment and restore commands](DEPLOYMENT.md)
- **AI.** Hybrid synthesis can make one scoped follow-up for other attributed services. Existing read-only graph tools supply bounded dependency observations. RAG fuses version-filtered lexical and optional vector results. The local frozen model passed 15/20, with 20/20 valid structure and citations, all five appropriate abstentions, one incorrect abstention, and two of seven complete multi-fault results. Lexical Recall@4 was 1.00 and MRR was 0.75 over four queries. Live Atlas and hosted provider quality remain unverified. [AI results](AI_EVALUATION_RESULTS.md)
- **Product.** Scoped OTLP/HTTP JSON persisted parent and child spans through an independent Node exporter. Adaptive latency is opt-in and integrates with existing detection, incidents and recovery. The Sentra Command investigation shows attributed services beside source-backed observations. The dedicated demo has a one-hour session and dedicated landing controls. [Adaptive rule capture](screenshots/expansion/adaptive-rule-1440.png) · [OTLP](TRACING.md)
- **Verification.** The gate covers 37 unit, 14 integration, 8 Chromium and 29 Python tests, compiling both production builds and checking lint, formatting and types. npm and Python audits found zero known vulnerabilities. Axe found zero violations across 11 samples in Chromium. Local dashboard p95 was 23.52 ms at 800 observations and 59.64 ms at 10,000. Landing JavaScript was 122,197 encoded bytes. [Performance](PERFORMANCE_OPTIMIZATION_REPORT.md)

The [Windows quick start](../README.md#windows-powershell) runs the app at port 5173. [Integrated demo](DEMO_GUIDE.md) · [Remaining limitations](KNOWN_ISSUES.md)

## Final verification · 10 December 2026

The compiled flagship workflow covered all six modules in one isolated demo. It checked registered health, the availability objective before and after the incident, a tenant-scoped waterfall and its related incident link, direct and transitive impact, the recorded deployment comparison, the cited runbook, and approval and storage of 32 healthy requests. It then resolved and replayed the incident and checked analytics and audit history. The walkthrough exercises the same routes covered by the individual tests further down.

An additional isolated run used a 30-second database rule window. After the approved action verified its 32 requests, the detector emitted a separate recovery event. Replay returned the recorded action success, signal recovery and human resolution in that order.

**Release gate.** 78 automated tests passed across 33 unit, 12 live integration, 8 Chromium and 25 Python checks. The separate deterministic evaluation passed 5/5. Lint, formatting, typecheck and both production builds passed. npm and Python audits found zero known vulnerabilities. Chromium exercised five viewport widths with dark and light themes. axe reported zero violations across 11 sampled views. Mobile Lighthouse performance was 96 on the expansion build.

The verified 10,000-observation dashboard p95 was **54.29 ms idle** and **59.79 ms during local inference**. The prior **102.61 ms** overlap remains part of the measured range. All benchmark observations were stored. The worker detected a different simulated fault within **324 ms** while the model ran. [Matched runs and resource samples](PERFORMANCE_OPTIMIZATION_REPORT.md)

The latest frozen hybrid sample passed **3/4** additional synthetic mechanisms at **1.893 s p95**. All four results had valid citations and structure. One incorrect abstention kept coverage at 3/4. There were no provider failures, timeouts or fallbacks in the sample. The operational table now shows recorded queue wait, duration, retry and classified failure counts, and provider tokens alongside the existing historical benchmark table. [Evaluation and model limits](AI_EVALUATION_RESULTS.md) · [Investigation dashboard capture](screenshots/expansion/ai-operations-1440.png)

The release configuration enforces independent production secrets and exact public HTTPS origins. Both GitHub jobs on `9d0e666` passed. The container job confirmed Redis outage readiness, recovery and recorded state after restart. Local Docker execution and public hosting remain outside the verified environment. [GitHub Actions run](https://github.com/Harshith1104/SentraOps/actions/runs/48489268815) · [Hosted setup and prerequisites](DEPLOYMENT.md)

## Engineering expansion · 9 December 2026

Sentra Command retains its operational status strip, service topology, keyboard search, evidence inspector, three-column investigation workspace and responsive layout. The six engineering additions fit the existing workspace.

| Addition    | Verified behavior                                                                                                                                                                                                              |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reliability | Counts eligible requests, excludes pre-revision observations and tracks paired burn windows. Two worker ticks produced one episode and one notification.                                                                       |
| Trace       | Two independent local HTTP services recorded a shared trace with a parent-child relationship and a correlated log. The waterfall also displays the observed failure response.                                                  |
| Impact      | A simulated inventory database fault showed direct checkout and catalog dependents and transitive gateway impact. Declared edges, trace-derived edges and confirmed failures have separate evidence.                           |
| Change      | A recorded deployment showed a possible regression from 0% to 50% errors in the scenario. A service-filtered dashboard excluded another application's release markers. Signed GitHub delivery used authenticated fixtures.     |
| Resolve     | A scoped worker verified all 32 healthy simulated requests after bound administrator approval. A mismatched approval, engineer approval and repeat execution were denied.                                                      |
| Replay      | Keyboard controls reconstructed recorded events from detection through resolution and opened the inspector. Integration checked ordering, audit visibility and cross-tenant denial. Chromium also exercised mobile light mode. |

**Verification.** 74 automated tests passed locally across 29 unit, 12 live integration, 8 Chromium and 25 Python checks. The separate deterministic evaluation passed 5/5. Lint, typecheck, frontend and backend builds passed, and npm and Python audits returned zero known vulnerabilities. Chromium covered 1920, 1440, 1280, 768 and 390 px layouts. Axe reported zero violations across ten checks including 320 px navigation. Firefox, WebKit and assistive technologies were outside this verified matrix.

**Performance.** The two idle 10,000-observation runs measured 61.03–67.94 ms dashboard p95 versus 57.27 ms in the redesign baseline. The 800-observation runs measured 27.00–36.42 ms versus 27.23 ms. The 10,000-observation run alongside local Ollama completed with zero errors at 102.61 ms p95. Every benchmark observation was stored. Landing JavaScript was 122,131 encoded bytes and mobile Lighthouse performance was 96. The prior 100,000-observation run remains the scale reference. [Workloads, query plans and limits](PERFORMANCE_OPTIMIZATION_REPORT.md)

**AI.** The unchanged compact hybrid passed 3/4 fresh mechanism cases, with one incorrect abstention and 4/4 valid citations and structured outputs. No provider error, timeout or fallback occurred. Earlier matched configuration and abstention comparisons keep their own denominators. The separately exercised checkout job took 11.783 s and accurately quoted a delayed span. Its initiating cause remained unresolved. [Evaluation and commands](AI_EVALUATION_RESULTS.md)

**Release.** The prior AI release was recovered as `62cd17e`. The feature series includes `b6ec76c` (Reliability), `e54349e` (Trace), `877901f` (Impact), `eb0101c` (Change), `85519d8` (Resolve) and `5f21ddc` (Replay). Both GitHub jobs passed for Replay, including the containerized feature workflow and storage verification after restart. Local Docker execution still requires a daemon. Hosted configuration is prepared for an authorized host with private MongoDB and Redis and TLS. No public instance was provisioned. [Repository](https://github.com/Harshith1104/SentraOps) · [GitHub Actions](https://github.com/Harshith1104/SentraOps/actions) · [Hosted prerequisites](DEPLOYMENT.md)

Run from the repository root on Windows.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start.ps1 -Sample
```

Open [SentraOps](http://127.0.0.1:5173), [API documentation](http://127.0.0.1:5173/api/docs/) or the [sample readiness endpoint](http://127.0.0.1:4100/health). Follow the simulated release, fault, trace, investigation, recovery and replay in the [demo guide](DEMO_GUIDE.md).

[Reliability](screenshots/expansion/reliability-1440.png) · [Trace](screenshots/expansion/trace-1440.png) · [Impact](screenshots/expansion/impact-1440.png) · [Deployment](screenshots/expansion/deployment-impact-1440.png) · [Recovery](screenshots/expansion/remediation-1440.png) · [Replay](screenshots/expansion/replay-1440.png) · [Mobile replay](screenshots/expansion/replay-light-390.png)

**Remaining boundaries.** Hosted TLS, external provider integrations, full backup and restore tests, deeper fault injection, statistical anomaly detection, and expanded operational AI metrics remain open. Resolve supports the isolated simulation. Trace collection supports the SDK ingest path and separate optional OTLP export. [Known issues](KNOWN_ISSUES.md)

## AI release verification · 8 December 2026

The release preserves the existing Sentra Command investigation workstation and adds verified source selection, explicit conflict abstention, compact provider references, resumable evaluation, a measured lexical reranking change and a benchmark panel sourced from validated records. Local Ollama and credential-free deterministic workflows both persisted tenant-scoped reports. The release hybrid passed 7/8, with 5/6 fresh mechanism cases, 2/2 appropriate abstention checks and 8/8 valid structured results. Earlier pipeline results remain recorded separately. [Comparison and reproducibility](AI_EVALUATION_RESULTS.md)

| Verification                           | Result                                                                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit, integration, Chromium and Python | 55 passed across 16 unit, 8 integration, 6 Chromium and 25 Python checks                                                                                                        |
| Static and build                       | Lint, formatting, typecheck, frontend and backend builds passed                                                                                                                 |
| Dependency audits                      | npm and Python audits reported zero known vulnerabilities after the ESLint dependency `minimatch` was updated in the lockfile. Python dependency consistency passed.            |
| Live processing                        | Queue overlap, duplicate rejection, native report persistence and cancellation were verified using simulated data                                                               |
| Load and frontend                      | 800 and 10,000 observations stored per run with zero request errors. Cold landing JavaScript was 122,123 bytes.                                                                 |
| Containers                             | Compose 2.39.4 parsed the default and sample/monitoring configurations. The Windows Docker daemon pipe was unavailable, so image builds and a container smoke test remain open. |

The Chromium matrix covered the account and workspace setup, tenant boundaries, simulated detection and resolution, source navigation, keyboard search, themes, responsive routes, versioned knowledge and assistant conversation persistence. [Investigation workspace capture](screenshots/release/investigation-1440.png) · [Evaluation dashboard capture](screenshots/release/ai-evaluation-1440.png)

Start the compiled Windows stack with `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start.ps1 -Sample`. Open the public demo, trigger a **Demo Lab** fault, open its incident, run **Hybrid**, and open **AI Investigations** for measured comparisons. The installation prerequisites and manual steps are in the [README](../README.md#windows-powershell). Native live tests require [opt-in provider setup](AI_ENGINEERING.md#enable-live-inference-on-windows).

The verified release scope is the local compiled product. Docker execution, hosted providers, Atlas vector retrieval and hosted deployment remain pending. The synthetic quality and single-host load measurements do not establish a production reliability or latency guarantee. [Load measurements](AI_OPTIMIZATION_REPORT.md) · [Deployment](DEPLOYMENT.md) · [Current limitations](KNOWN_ISSUES.md)

## Sentra Command redesign · 3 December 2026

The local product adds an operational command strip, workspace search, service topology with declared dependencies, a correlated timeline, contextual inspectors and an evidence-first investigation workspace. The redesign includes before-and-after Chromium captures, a responsive simulated preview and both themes. [Redesign report](REDESIGN_REPORT.md)

The local 120-request workload with eight concurrent dashboard readers measured p95 of 27.23 ms at 800 observations and 57.27 ms at 10,000 observations. An additional ingestion run stored 100,000 observations across four applications and eight services. All three workloads recorded zero request errors. The public entry transferred 63% less JavaScript. [Baseline and comparison](PERFORMANCE_OPTIMIZATION_REPORT.md)

Run the [Windows setup and launcher](../README.md#windows-powershell), then use the public **Explore live demo** action. **Demo Lab** shows a scenario's queue receipt and links to the observed incident and recovery when available. [Demo guide](DEMO_GUIDE.md) · [Regression checks](REGRESSION_TEST_REPORT.md) · [Current limitations](KNOWN_ISSUES.md)

## Previous delivery · 1 December 2026

**Verification date** · 1 December 2026

**Release status** · The local deterministic product passed verification against production build artifacts. The original requirements have been audited. A hosted production release still requires container execution, staging controls and validation of whichever external integrations are enabled. [Requirements matrix](REQUIREMENTS_AUDIT.md) · [Known issues](KNOWN_ISSUES.md)

## 1. Recovered implementation

The original brief was recovered from the prior session attachment. The repository already contained the application, npm lockfile, built frontend and Node output, eight captured views, and a passing Playwright run. The branch was `main` with no commits, so the recovery used the working tree, file timestamps, the session transcript, and npm logs.

The last shell invocation on 29 November started at 14:42 IST and was recorded as this command.

```powershell
npm.cmd install --save-dev '@eslint/js@^10.0.1' --package-lock-only --no-fund; if($LASTEXITCODE){exit $LASTEXITCODE}; npm.cmd ci --no-fund; if($LASTEXITCODE){exit $LASTEXITCODE}; npm.cmd run lint; if($LASTEXITCODE){exit $LASTEXITCODE}; npm.cmd audit --audit-level=high
```

Each npm log ended with exit code 0, including the clean install, lint and audit. The interruption happened before the results were handed over. A fresh `npm ci` on 1 December installed 570 packages and audited 584 with zero reported advisories.

## 2. Implemented features

- Tenant-scoped accounts, workspaces, invitations, member roles, sessions, API credentials, and audit history.
- Application and service catalog, SDK ingestion, logs and traces, telemetry dashboard, deployment records, configurable rules, and live invalidation.
- Incident lifecycle and assignment, comments, notifications, engineer review, analytics, and archived postmortems.
- Read-only investigation tools, structured grounded reports, assistant with private conversations, lexical retrieval, document versions, PDF extraction, and optional providers and Atlas vectors.
- Simulated commerce environment with isolated fault scenarios, recovery samples and working data-backed pages.

## 3. Architecture and stack

React 19, Vite 7, TypeScript, Redux Toolkit, Tailwind, Recharts and Socket.IO render the workspace. Express 5 validates requests with Zod and manages authorization and tenant data with Mongoose and MongoDB 8. Redis 7.4 and BullMQ carry asynchronous operations and event invalidation. A private FastAPI service validates structured requests with Pydantic and runs deterministic analysis or a configured model adapter. OpenTelemetry and Prometheus instrumentation are present. [Architecture](ARCHITECTURE.md) · [System design](SYSTEM_DESIGN.md) · [Database design](DATABASE_DESIGN.md)

| Path                                                           | Responsibility                                                    |
| -------------------------------------------------------------- | ----------------------------------------------------------------- |
| `apps/web`, `apps/api`, `apps/worker`, `apps/ai-service`       | Browser app, tenant API, operations queue, and private processing |
| `packages/shared`, `packages/config`, `packages/telemetry-sdk` | Contracts, environment configuration and SDK                      |
| `demo/sample-application`                                      | Simulated commerce signals and optional standalone HTTP service   |
| `infrastructure`, `.github/workflows`                          | Container, collector, metrics, AWS reference and CI configuration |
| `scripts`, `tests`, `docs`                                     | PowerShell and WSL helpers, verification, evaluation and handover |

## 4. Exact startup and ports

From the repository root on Windows, install Node.js 24 and Python 3.10 or newer. Use Python 3.11 or newer for the separate audit environment. Start MongoDB and Redis through Ubuntu 22.04 WSL or supply equivalent local connections.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start.ps1 -Sample
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/verify.ps1 -CaptureScreenshots -Performance
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/stop.ps1
```

Add `-SkipData` to start when MongoDB and Redis are already supplied by your environment. For development with live reload, stop the managed stack and run `npm.cmd run dev`. Use `npm start` for a foreground compiled local run, with data services started separately. [Windows prerequisites](../README.md#windows-powershell)

```powershell
docker compose config --quiet
docker compose up --build -d
docker compose ps
docker compose down
```

| Interface                         | Native local address                     | Compose                                     |
| --------------------------------- | ---------------------------------------- | ------------------------------------------- |
| Workspace and API docs            | `http://127.0.0.1:5173` and `/api/docs/` | Same published address                      |
| Express API                       | `http://127.0.0.1:4000`                  | Internal 4000                               |
| Worker readiness                  | `http://127.0.0.1:4001/ready`            | Internal 4001                               |
| FastAPI health                    | `http://127.0.0.1:8000/health`           | Internal 8000                               |
| Sample HTTP service               | `http://127.0.0.1:4100` with `-Sample`   | 4100 with sample profile                    |
| MongoDB and Redis                 | `127.0.0.1:27017` and `127.0.0.1:6379`   | Loopback host bindings                      |
| Collector, Prometheus and Grafana | Optional                                 | 4318, 9090 and 3000 with monitoring profile |

## 5. Demonstration verified against the compiled stack

The verification signed in, created a regular workspace, registered an application and service, and started the compiled sample with a scoped key. One SDK request appeared in MongoDB and matched the application-filtered dashboard count. The same operator then opened a separate simulated commerce workspace. The dashboard contained 5,608 seeded requests at the recorded sample point.

The demo sent a database timeout burst, and the worker detected the incident in **1.29 seconds from enqueue to observed detection**. The deterministic investigation recorded **eight tools**, **two runbook citations** that resolved to the source version, and **two recommendations**. After approval, healthy samples were submitted. A **30-second test rule window** and scheduled re-evaluation produced a recorded recovery **36.79 seconds** after healthy enqueue. Resolution, analytics history, audit entry and archived JSON all verified. The production default database rule window is 120 seconds. [Demo instructions](DEMO_GUIDE.md)

## 6. Test and performance results

| Verification                        | Result                                                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Clean lockfile install              | Passed with 570 installed packages                                                                     |
| ESLint, Prettier and TypeScript     | Passed                                                                                                 |
| Compiled frontend and backend       | Both passed. Vite emitted upstream Zod comment warnings                                                |
| Vitest unit and component tests     | 16 passed                                                                                              |
| API, worker and service integration | 7 passed                                                                                               |
| Playwright Chromium                 | 5 passed across the production bundle and compiled API                                                 |
| Python and FastAPI                  | 11 passed. `pip check` reported no broken requirements                                                 |
| Dependency audits                   | Zero reported npm and Python advisories after updating the Python tooling                              |
| Compose syntax                      | Core, sample and monitoring profiles validated. Docker daemon unavailable for image builds and startup |
| Windows startup and stop            | PowerShell setup started the compiled stack and the sample. Stop released the managed service ports    |

| Local workload      |      Count | Concurrency | Requests/s |      p50 |      p95 |      p99 | Errors |
| ------------------- | ---------: | ----------: | ---------: | -------: | -------: | -------: | -----: |
| Telemetry ingestion | 40 batches |           4 |     297.39 | 12.00 ms | 16.08 ms | 18.07 ms |      0 |
| Dashboard reads     |  120 reads |           8 |     105.50 | 76.53 ms | 84.67 ms | 88.83 ms |      0 |

All 800 observations were visible through the dashboard after **419.01 ms** including queue processing and polling. This was a loopback burst on one Windows host. The test used Windows, Node 24.14.1, npm 11.11.0, Python 3.10.11 and 3.14.0, MongoDB 8.0.23, Redis 7.4.9, and Chromium through Playwright 1.65.1. [Testing](TESTING.md) · [Performance](PERFORMANCE.md)

## 7. AI engineering and evaluation

Credential-free deterministic analysis passed **5 of 5** labelled cases. The final verification run reported **0.301 ms p95** for the in-process deterministic engine. The browser and integration evidence runs went through the API, Redis, worker, MongoDB and FastAPI. The evaluator's in-process number measures a different boundary.

Real local Ollama inference completed a persisted database investigation and a cited incident-scoped assistant answer. The investigation took **119.638 seconds over two attempts**, including a **55.679-second** completing attempt. The assistant took **5.362 seconds**. The `qwen2.5-coder:7b` evaluation returned four structurally valid responses and passed **2 of 5** full cases at **27.108 seconds p95**. OpenAI-compatible hosted inference, Gemini and Atlas semantic retrieval require external credentials or infrastructure. [AI measurements and case outcomes](AI_ENGINEERING.md) · [RAG pipeline](RAG_PIPELINE.md) · [Investigation tools](AGENT_WORKFLOW.md)

## 8. Security findings

The handover fixed shared credential/session rate limits, incomplete text redaction for quoted credentials and Basic authorization, and validation of IDs beyond the actual live provider input. The pre-fix Python environment audit flagged three packaging or audit-tool dependencies. The isolated post-fix scans reported zero known advisories. The live integration covered authorization, rotation and revocation, replay denial, webhook signature fixtures, key scope, tenant-filtered MongoDB indexes, and evidence isolation. [Security audit](SECURITY.md)

## 9. Screenshots and visual verification

![SentraOps overview against the production bundle](screenshots/overview-1440.png)

- [Landing](screenshots/landing-1440.png), [dark overview](screenshots/overview-1440.png), and [light overview](screenshots/overview-light-1440.png).
- [1920×1080](screenshots/overview-1920.png), [1280×800](screenshots/overview-1280.png), [768×1024](screenshots/overview-768.png), and [390×844](screenshots/overview-390.png).
- [Incident investigation](screenshots/investigation-1440.png), [evidence explorer](screenshots/investigation-evidence-1440.png), [analytics](screenshots/analytics-1440.png), and [audit log](screenshots/audit-1440.png).

The visual pass opened 27 public, workspace and detail views in Chromium. The automated workspace matrix covered five widths and checked navigation and overflow. A separate control pass exercised application keys and edits, GitHub configuration, service and deployment forms, settings, team invitations, knowledge versions and removal, filtering and exports, notifications, incident assignment, and every Demo Lab scenario control. Screens show simulated data. Cross-browser, screen-reader and exhaustive form-state coverage remain open.

## 10. Credentials, limitations and deployment readiness

The local demo runs without paid services. Hosted models use `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, and optional `AI_BASE_URL`. The private service shares an independent `AI_SHARED_SECRET` with Express and the worker. Atlas adds `ATLAS_VECTOR_INDEX` and optional `EMBEDDING_MODEL`. GitHub OAuth uses `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `GITHUB_CALLBACK_URL`. Real GitHub events need a separately configured webhook and matching signing secret. External password reset uses `SMTP_URL` and `MAIL_FROM`. [Exact AI setup](AI_ENGINEERING.md) · [Deployment settings](DEPLOYMENT.md)

The native build is reproducible and the Docker and AWS artifacts are ready for a staging run. Production rollout still needs image builds, target TLS and private networking, provider checks, backups and restore validation, sustained load, and staging fault tests. API and worker cross-collection updates are a remaining consistency boundary. No paid resources were provisioned and no changes were pushed. [Known issues](KNOWN_ISSUES.md)
