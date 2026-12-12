# Implementation status

## Durable job recovery · 13 December 2026

- Render Hobby billing was confirmed by the account owner with no payment method. AWS Singapore Atlas M0 `sentraops-demo` reached `IDLE` with a cluster-scoped application user. Render provisioned one Singapore Free service with auto-deploy off and accepted the application build. Startup failed while Atlas ingress was closed. The authenticated service's outbound CIDRs are needed for both Atlas and Aiven, followed by a retry of the same verified commit and hosted acceptance. [Exact checkpoint](DEPLOYMENT.md#compact-on-demand-demo-candidate)
- The MongoDB ledger and tenant-scoped worker leases passed five disposable integration tests covering publication failure and reconnect, queue-state loss, simultaneous reconciliation, interruption, terminal retries, and expired guests. Chrome, Firefox, and WebKit passed the local recruiter flow with durability enabled. An isolated WebKit rerun verified the successful acknowledgement after an earlier timeout on its transient toast. Axe found zero violations across 16 local views.
- All three CI jobs passed for `00c141e`. The compact image peaked at 286,330,880 bytes at 0.1 CPU and 512 MB. CI erased the disposable AI queue after acceptance, completed the recovered investigation, replayed an already successful remediation without changing its verification or history, and confirmed restart persistence. [CI run](https://github.com/Harshith1104/SentraOps/actions/runs/49038901209)

## Compact deployment checkpoint · 13 December 2026

- Validated Railway, Vercel, Atlas, Aiven and Render sessions. Render's existing workspace was empty and Atlas Project 0 had no clusters. Render CLI validated the compact Free Blueprint. All three GitHub Actions jobs passed for `d3f7676`. The compact container peaked at 257,806,336 bytes under the 512 MB and 0.1 CPU limits. CI verified readiness, WebSocket upgrade, isolated guests, both queues, a cited deterministic report and report persistence after restart. The separate OCI Compose backup and isolated restore passed in the same run. [CI run](https://github.com/Harshith1104/SentraOps/actions/runs/49035933814)
- Aiven Free passed TLS and the isolated BullMQ delayed, retry, deduplication and worker-restart probe. The service had `noeviction`, about 5.14 MB used against a 311 MB cap, and AOF disabled. Snapshot recovery does not guarantee recovery of recently accepted jobs. Render billing safeguards and a durable queue are activation gates. No cloud resources were created. [Deployment](DEPLOYMENT.md#compact-on-demand-demo-candidate)
- The local 98-test suite passed. The simulated incident workflow passed in Chromium, Firefox and WebKit. Axe reported zero violations in 16 sampled views and no uncaught page errors. Local npm and Python dependency audits reported zero known vulnerabilities.
- The local Ollama replay passed 5/5 persisted cases with 7/7 mechanisms, all citations valid and one expected abstention. MiniLM Recall@4 remained 0.96 on the 25-query retrieval fixture. The deterministic fixture passed 5/5. [AI evaluation](AI_EVALUATION_RESULTS.md)

## Hyderabad activation · 13 December 2026

- Validated and refreshed the OCI session. Read-only inventory confirmed Hyderabad AD-1, one existing VCN and subnet, zero instances, boot volumes, block volumes and public IPs, and sufficient Always Free allocation for the requested size.
- The single `--capacity-attempts 1` launch for `VM.Standard.A1.Flex` with 2 OCPUs, 12 GB RAM and 64 GB Balanced boot storage was rejected for insufficient A1 host capacity. HTTPS and hosted smoke tests remain pending. [Deployment checkpoint](DEPLOYMENT.md#hyderabad-cli-provisioning)
- Added a resumable PowerShell activation procedure with explicit Free Tier and creation confirmation, pinned SSH host verification, HTTPS checks and rollback to the verified release. This documentation pass made no OCI launch.
- Updated the README and interview guide with release-scoped measurements. Two focused local Chromium tests passed for the simulated incident walkthrough, dashboard and mobile navigation. Reviewed rendered views and kept the application unchanged.

## Final release verification · 12 December 2026

- Validated the Oracle browser-authenticated CLI session and fixed SDK keyword arguments for boot and block volume inventory. The live apply created the dedicated restricted network and reached Oracle's bounded compute retry. Hyderabad AD-1 rejected both sizes. The follow-up inventory confirmed zero VMs, boot volumes, block volumes and public IPs. [Deployment checkpoint](DEPLOYMENT.md#hyderabad-cli-provisioning)
- Confirmed the final one-attempt capacity check received the same rejection. OCI reported zero cost entries at the time of the query. Public HTTPS, hosted restart and backup acceptance await compute capacity. [Deployment](DEPLOYMENT.md)
- Improved the matched five-case investigation replay from 2/5 to 5/5. The fresh persisted holdout passed 5/5, the frozen supplied-evidence regression passed 20/20 on its first pass, and the credential-free deterministic evaluation passed 5/5. MiniLM retrieval and the three-service review are intact. [AI evaluation](AI_EVALUATION_RESULTS.md)
- Verified 98 automated tests, the Firefox and WebKit recruiter workflows and zero axe violations across 16 sampled views. The compiled local app is ready on loopback. [Release report](FINAL_DELIVERY_REPORT.md)
- Repeated dashboard measurements against `0b2d6f3` on the same host and found no basis for a query rollback. The adaptive confirmation experiment still missed one labelled fault with no false-alert reduction. [Performance results](PERFORMANCE_OPTIMIZATION_REPORT.md)

## Hyderabad rollout · 12 December 2026

- Installed Oracle OCI CLI 3.98.0 in an isolated user environment, launched the official browser flow, and created a dedicated local SSH key. Tenancy inventory and provisioning require the Oracle callback to complete. Use the CLI command and then the read-only inventory in the deployment guide. [Deployment](DEPLOYMENT.md#hyderabad-cli-provisioning)
- Prepared bounded Hyderabad A1 provisioning with resource and ingress checks, one ephemeral IPv4 address, and a capacity-specific retry. The SDK imports, CLI help and quota boundary checks passed locally.
- Added a three-service investigation bound and one same-service follow-up for distinct logs. Adaptive confirmation was evaluated against separate development and frozen workloads. The production detector retains the previous policy because confirmation missed a fault and did not reduce false alerts in the frozen workload.
- The compiled persisted evaluation passed 9/12, found 14/16 labelled mechanisms and cited valid sources in all 12 cases. The frozen fixture passed 19/20, and its one provider failure passed a separate retry. [AI evidence](AI_EVALUATION_RESULTS.md)
- The compiled local release gate passed 96 tests. Firefox and WebKit also passed the flagship workflow. Axe reported zero violations across 14 views including the investigation and evidence inspector. [Release results](FINAL_DELIVERY_REPORT.md)
- Next hosted verification starts with the official Oracle sign-in callback, then read-only tenancy inventory, bounded A1 provisioning, SSH and HTTPS acceptance. [Exact commands](DEPLOYMENT.md#hyderabad-cli-provisioning)

## Zero-cost rollout · 10 December 2026

- Recovered the clean `7443a22` release and its 90-test baseline. The current Oracle Always Free A1 allowance supports a single 2-OCPU, 12-GB ARM64 demo VM. No authorized OCI account or VM was available. [Deployment and signup](DEPLOYMENT.md)
- Added a single-VM Compose profile with private authenticated data services, bounded logs and memory, deterministic AI, host-side HTTPS configuration and retained backups. ARM64 image builds, concurrent guest isolation, boot health, backup restoration and restart persistence passed alongside the original CI jobs. [Infrastructure CI](https://github.com/Harshith1104/SentraOps/actions/runs/48598443055)
- The live MongoDB regression drained 1,201 expired demo observations across bounded passes and preserved unrelated workspaces.
- Verified MiniLM on 25 matched queries. Local semantic Recall@4 was 0.96 and MRR@4 was 0.893. The compiled six-case pipeline replay passed 4/6, found 7/9 labelled mechanisms and retained the frozen 20/20 regression. [AI evaluation](AI_EVALUATION_RESULTS.md)
- Verified the saved guide, approval and replay on Chromium, Firefox and WebKit. Axe found zero violations across 12 views. Compiled loopback p95 was 23.06 ms at 800 observations and 66.97 ms at 10,000, with no HTTP errors. [Delivery](FINAL_DELIVERY_REPORT.md)
- Final local gate passed 94 tests, deterministic 5/5, lint, formatting, type checking, builds and dependency audits.
- Next public rollout step is operator-authorized OCI Free Tier provisioning and DNS. The demo's HTTPS acceptance and sustained workload measurement remain staging checks. [Deployment](DEPLOYMENT.md)

## Service-scoped release · 10 December 2026

- Pushed `cbdfb53` with Python 3.10 compatibility, scoped OTLP, adaptive latency and isolated hosted safeguards. Both jobs passed. [Cloud candidate CI](https://github.com/Harshith1104/SentraOps/actions/runs/48537884483)
- Replaced first-selection gating with independent service scopes. The reviewed multi-fault replay improved from 2/7 complete to 7/7. The separate synthetic holdout passed 20/20 with all 10 multi-fault cases complete, all five expected abstentions and zero provider failures. Scoped retrieval matches document metadata, and the evaluation dashboard now shows diagnostic breakdowns. [Results and reproduction](AI_EVALUATION_RESULTS.md)
- Fixed contradiction assignment when one service abstains. The Python 3.10 regression and full frozen 20-case replay passed with the corrected scope. [AI evaluation](AI_EVALUATION_RESULTS.md)
- The matched eight-window adaptive fixture detected three labelled fault windows compared with one for the fixed threshold. Both produced zero false alerts in five labelled normal windows. [Benchmark](PERFORMANCE_OPTIMIZATION_REPORT.md)
- Final local gate passed 38 unit, 14 integration, 8 Chromium and 30 Python tests, deterministic 5/5, lint, build, formats, types and both audits. Axe returned no violations in 11 sampled views. Dashboard p95 reached 29.68 ms at 800 and 64.25 ms at 10,000 while idle, and 59.71 ms at 10,000 during inference. [Delivery](FINAL_DELIVERY_REPORT.md)
- Next deployment step is to bring up staging on an authorized Linux host with DNS, private MongoDB and Redis, then validate public HTTPS, live updates and a staged restore using [the hosted procedure](DEPLOYMENT.md).

## Cloud and AI expansion · 10 December 2026

- Recovered the clean, synchronized `638c161` release. Its two GitHub jobs passed and the compiled local web, API, worker and AI readiness endpoints responded.
- No existing cloud, DNS, private datastore or hosted AI access was identified. Complete hosted configuration and isolated backup/restore verification first. Then verify bounded multi-source investigations, retrieval and detection against synthetic fixtures before changing the investigation UI.
- Pushed `f5974cb` with the hosted runtime limits, deterministic dedicated demo and CI backup/restore. Both GitHub jobs passed. The restored fixture preserved the scoped incident, telemetry, investigation and remediation. [CI](https://github.com/Harshith1104/SentraOps/actions/runs/48498600390)
- Verified direct OTLP/HTTP JSON with an independent Node exporter, adaptive latency with persisted observations, and service attribution in the compiled investigation view. Added bounded graph evidence, lexical/vector rank fusion and a guarded hybrid follow-up. The frozen local live run passed 15/20 with all citations and output shapes valid, and two of seven multi-fault cases complete.
- Fixed the Python 3.10 synthesis deadline. The native checkout completed and persisted in 7.437 s, cancellation left no report, and frozen evaluation replayed 15/20 with unchanged labels. The shared deadline test verifies the timed-out follow-up cleans up. Next: inspect the five missed multi-fault cases as development examples and measure scoped service-group synthesis on a separate holdout.
- Hosted activation still requires an authorized Linux host, approved public DNS or HTTPS hostname and private datastore access. Start with the Compose and restore commands in [deployment](DEPLOYMENT.md). Enable opted-in vector/model providers only after their access and budgets are approved.

## Final release handover · 10 December 2026

- Recovered and pushed the hosted configuration, curated captures, accessibility correction and expanded flagship test as `9d0e666`. Its native and container GitHub Actions jobs passed. The container job verified Redis outage readiness, reconnection and persisted incident data across a restart.
- The compiled flagship walkthrough now inspects the application and SLO, follows a failed trace to the incident, compares the deployment, opens the cited runbook and verifies the administrator-approved recovery, replay, analytics and audit.
- A separate isolated run with a 30-second rule verified that Replay orders stored recovery success, the detector's **Signal recovered** event and human resolution in sequence.
- The matched repeat measured 24.05 ms dashboard p95 at 800, 54.29 ms idle at 10,000 and 59.79 ms at 10,000 during Ollama inference. Zero HTTP errors occurred. Parallel incident detection completed in 324 ms. The earlier 102.61 ms measurement remains in the report.
- Reused the exact frozen provider configuration. Four additional fresh synthetic mechanism cases passed 3/4, with valid structure and citations on all responses. A development replay reproduced the CPU-cap abstention. Operational AI measurements and production origin and secret validation were added at this cutoff.
- The release gate passed 33 unit, 12 live integration, 8 Chromium and 25 Python checks. Deterministic evaluation passed 5/5. Lint, formatting, typecheck, compiled builds and npm and Python audits passed. Axe reported zero violations across 11 sampled views.
- Hosted rollout needs an approved host, DNS and private services. Run the hosted Compose commands from [deployment](DEPLOYMENT.md) after those are supplied, then verify HTTPS, live updates and backup restoration in staging. The remaining design limits are in [known issues](KNOWN_ISSUES.md).

## Replay and release verification · 9 December 2026

- Resolve was committed and pushed as `85519d8`. Its CI browser runs found an ambiguous incident link during route transitions. The flagship test now scopes the click to the **Incident records** table.
- Replay was pushed as `5f21ddc`. It builds an ordered read-only sequence for the incident with scoped request observations, cursor reconstruction, investigation milestones and approvals. Both GitHub jobs passed, including the containerized incident and persistence check after restart.
- Local verification passed 29 unit, 12 live integration, 8 Chromium and 25 Python tests, zero npm and Python advisory findings, and zero axe violations across ten checks after the reliability markup fix. Matched 10,000-observation idle dashboard p95 reached 61.03–67.94 ms with zero errors. The same size during live inference reached 102.61 ms. Mobile Lighthouse was 96.
- The deterministic benchmark repeated at 5/5. Four fresh frozen Ollama hybrid cases passed 3/4, with valid structure and citations on every response. Checkout ran on the compiled live worker, persisted its cited slow-span observation, and left the initiating cause open. [Delivery evidence](FINAL_DELIVERY_REPORT.md)
- Deployment configuration parses with required credentials and production mode. Next, obtain authorization for a staging host, DNS and private datastores, run the verified hosted Compose commands, then validate TLS, WebSocket/SSE behavior, backups and rollback through an independent browser session. [Deployment](DEPLOYMENT.md)

## Engineering expansion recovery · 9 December 2026

- Reverified the previous AI milestone with 16 unit, 8 integration, 6 Chromium and 25 Python checks plus deterministic 5/5. Committed and pushed it as `62cd17e` on `main`. Local verification uses the isolated `sentra_expansion_verify` database and queue prefix `sentra-expansion-verify`.
- Valid idle baseline runs measured 31.22 and 28.14 ms dashboard p95 at 800 observations and 57.58 ms at 10,000. The fourth run stored its telemetry but hit 62 dashboard HTTP 429s after the earlier runs shared one IP quota. Its latency is excluded.
- Local Compose parses the default and optional profiles. The Windows engine pipe and WSL Docker socket are absent. CI on `62cd17e` built the images, but the native test job stopped because the runner kernel is incompatible with MongoDB 8.0.23. The follow-up uses a pinned compatible CI database and tests the proxy, demo workflow and storage across a restart.
- Next milestone is Sentra Reliability, followed by Trace, Impact, Change, Resolve and Replay. Keep AI inference isolated and run the focused unit, integration and browser tests after each slice. Reproduce the built baseline using `npm.cmd run build` and `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start.ps1 -Sample`.

## Reliability and container milestone · 9 December 2026

- The GitHub container job for `2bf7892` completed the simulated browser workflow and verified persisted telemetry, investigation and resolution after restarting the stack. CI used MongoDB 7.0.48 in isolated volumes. The loopback Windows deployment continues to use MongoDB 8.
- CI also detected two new MongoDB driver advisories. Pinned Mongoose 9.13.3 and verified driver 7.9.1, with zero findings in the subsequent npm audit. The 19 unit and 9 live integration checks passed on the upgrade.
- Added availability and latency objectives in `reliability.ts`, `db.ts`, `packages/shared/reliability.ts` and the lazy Reliability route. The live integration fixture verified 12 eligible unique observations, excluded a pre-revision event, and kept one burn episode and notification across two worker ticks. Compiled builds, typecheck, lint and targeted Chrome workflows for the original incident and objective form passed. [Reliability](RELIABILITY.md)
- Next task is the Trace explorer. Verify request spans, parent relationships and links with the independently instrumented sample and `npm.cmd run test:integration`.

## Trace milestone · 9 December 2026

- `5d7df52` (driver upgrade) and `b6ec76c` (Reliability) are on GitHub. Both GitHub jobs for `b6ec76c` passed, including the containerized simulated resolution and restart.
- Added structured traces to the existing telemetry schema, SDK and Trace route. The independent sample sent real checkout and inventory HTTP spans with a shared trace identity, a parent relationship and correlated logs. The fixture also verified a failed dependency response and cross-tenant denial. Demo Lab spans remain labelled simulated.
- Lint, typecheck, compiled builds, 21 unit checks, the focused SDK integration check and the Chromium trace workflow passed. [Trace design and demo](TRACING.md)
- Next task is Impact in the existing Services topology. Use the same registered dependencies, validate graph scope and verify a simulated database failure from the incident.

## Impact milestone · 9 December 2026

- Trace was pushed as `e54349e`. Impact extends the existing Services topology and the incident context sidebar. Its bounded graph source is also used by read-only agent evidence collection.
- 23 unit and 10 live integration checks passed, including cycles, multiple roots, scoped paths and observed-only two-service trace edges. Chromium identified potential checkout and gateway impact from a simulated inventory database failure and finished the original investigation and resolution workflow. Lint, typecheck and builds passed.
- Next task is deployment comparison using the existing records and indexed request telemetry. Exercise the manual submission and signed GitHub fixtures, then add Demo Lab remediation and incident replay.

## Change milestone · 9 December 2026

- Impact was pushed as `877901f` and both GitHub checks passed. Deployment comparison uses 30-minute before and after windows, at least 20 eligible requests per window and fixed error/latency thresholds. The inspector labels temporal regressions, incomplete windows and overlapping changes. Chart markers use deployment records returned by the existing dashboard query.
- Signed fixtures verified repository association, successful-deployment timestamps, logical duplicate handling and rejection of a mismatched signature. A filtered dashboard kept unrelated application releases out of its markers. 25 unit and 11 live integration checks passed. Compiled Chromium recorded a simulated release, triggered inventory degradation, showed the possible regression and opened its telemetry.
- Next task is human-approved Demo Lab remediation with immutable binding, worker retry verification and a read-only incident replay.

## Resolve milestone · 9 December 2026

- Change was pushed as `eb0101c`. Resolve adds a demo-only proposal, preflight, administrator approval, bounded worker execution and persistence verification. The action emits exactly 32 healthy simulated requests and leaves both the original fault evidence and the human resolution decision intact.
- 27 unit and 12 live integration checks passed. Tests rejected expired and modified approvals at the decision boundary, denied engineer and foreign-workspace approval, verified cancellation and avoided duplicate successful execution. Compiled Chromium completed proposal, approval, persisted recovery and audit verification in the main demo.
- Next task is Replay. Reconstruct from recorded lifecycle states, scoped request observations, deployments and remediation history. Run the full release matrix after wiring the replay cursor.

## Release verification checkpoint · 8 December 2026

- Recovered the original Ollama 2/5 run, all four historical configuration runs, the complete refined hybrid checkpoint and the previously reviewed eight-case evaluation.
- Added a source-selection contract for live hybrid, scoped agent prerequisites and an authenticated benchmark endpoint. Expanded the synthetic corpus by 50 labelled cases. The intermediate frozen hybrid passed 10/10. The release pipeline with compact provider references passed 7/8, including 5/6 fresh mechanism cases and 2/2 abstention regressions. The reviewed conflict regression returns an explicit abstention and still misses its expected diagnosis.
- Changed lexical reranking. On four noisy queries, Recall@4 stayed at 1.00 and MRR moved from 0.625 to 0.750. No superseded or foreign document appeared.
- The compiled local Ollama worker persisted a verified report, rejected a duplicate and stored and detected a separate simulated incident during inference. Before compaction the checkout fixture reached its token ceiling twice. After compaction it persisted an abstention in 6.726 s. Cancellation and replacement left both requests cancelled. The overlapping 10,000-record dashboard run stored every observation with zero HTTP errors at 83.76 ms p95. Landing JavaScript was 122,123 bytes.
- Backend and frontend builds, lint, typecheck, 16 unit, 8 integration, 6 Chromium and 25 Python checks passed. Audits reported zero known dependency vulnerabilities. New screenshots and sanitized benchmark results are in `docs/screenshots/release` and `docs/ai-benchmarks.json`.
- Remaining execution is the isolated Docker smoke test when an engine is available. The next command is `docker compose -p sentraops-release-smoke up --build -d` with the loopback port settings in [deployment](DEPLOYMENT.md). The [evaluation results](AI_EVALUATION_RESULTS.md) list exact resumption commands. [Final delivery](FINAL_DELIVERY_REPORT.md)

## Advanced AI implementation ? 4 December 2026

- Preserved Sentra Command layouts and the original 41 tests. Added shared configuration contracts, model/verification metadata, dedicated AI worker concurrency, scoped read-only model tool planning, hybrid excerpt gates, diversified retrieval and the investigation evaluation table.
- Reproduced deterministic 5/5 and live Ollama 2/5 before changing the inference path. Provider is local qwen2.5-coder:7b. Offline comparisons and the eight-case synthetic held-out corpus retain reports and failures under .runtime/ai-*.json.
- Unit 16, integration 8 and Chromium 6 passed after the initial implementation. Expanded Python safety tests and final worker planning checks are being finalized. Landing JavaScript measured 122,120 bytes, with no extra initial AI dependencies.
- Measured 800-record dashboard p95 before implementation at 39.95 ms. A 10,000-record post-change run during local inference measured 82.55 ms, with all records stored and zero HTTP errors. The prior 57.27 ms result remains historical and these runs do not establish an equivalent performance improvement.

Next steps for this checkpoint are to finish the four live fixture configurations, restart the isolated live service with the final source, run the held-out hybrid corpus, and rerun the final static, worker integration and browser checks. See [AI implementation](AI_IMPLEMENTATION.md).

## Sentra Command redesign · 3 December 2026

The initial source snapshot is `F:\DevTemp\sentraops-baseline-20261203-005259.zip`. It contains the Git-visible files from the unborn branch and excludes ignored runtime data. Before captures live in `docs/screenshots/before`. The active verification stack uses an isolated database and queue prefix.

| Phase                         | Verified progress                                                                                                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline                      | 16 unit, 7 integration and 5 Chromium checks passed. Captured the baseline UI and measured both dataset sizes, browser resources and scoped MongoDB plans.                                         |
| Design system and shell       | Graphite and light themes, scoped status strip, workspace search, recent resource routes and modal focus return are implemented.                                                                   |
| Core and supporting workflows | Metric ledger, incident watch, operational timeline, service topology, inspectors, investigation workstation, audit filters and Demo Lab worker status are implemented.                            |
| Hardening                     | Tenant-scoped search, topology writes and job reads. A regression run passed 16 unit, 8 integration, 6 Chromium and 11 Python tests, plus 5 of 5 deterministic cases.                              |
| Optimization                  | Dashboard p95 88.00 → 27.23 ms at 800 records and 349.96 → 57.27 ms at 10,000, with zero errors. Chart and auth chunks load by route.                                                              |
| Final checks                  | Clean install, lint, format, typecheck and builds passed. Final regression passed 16 unit, 8 integration, 6 Chromium and 11 Python tests. Both package audits reported zero known vulnerabilities. |
| Final measurements            | The 100,000-observation run stored every record across 4 applications and 8 services. Landing Lighthouse scored 96 mobile and 100 desktop for performance. Six axe samples had zero violations.    |

The final production verification stack is running at `http://127.0.0.1:5173` with the `sentra_redesign_regression` database and `sentra-redesign-regression` queue prefix. Load measurements used separate simulated workspaces. Final screenshots are in `docs/screenshots/after`. The in-app browser connection failed, and the installed Playwright Chromium ran the captures, keyboard checks and viewport matrix. [Baseline](PERFORMANCE_BASELINE.md) · [Design](DESIGN_SYSTEM.md) · [Regression results](REGRESSION_TEST_REPORT.md)

The open verification work is the 2.5-second mobile LCP target, field INP, cross-browser and screen-reader coverage, and previously listed staging integrations. Reproduce the mobile target with the Lighthouse command in the [performance report](PERFORMANCE_OPTIMIZATION_REPORT.md), then compare browser timings with `node tests/performance/browser.mjs`. Use `CAPTURE_SCREENSHOTS=true` and `CAPTURE_SCREENSHOTS_DIR=docs/screenshots/after` for replacement captures. [Release boundaries](KNOWN_ISSUES.md)

## Previous delivery

The 1 December 2026 verification used the existing SentraOps repository, compiled Node services, the compiled standalone sample, and the Vite production bundle. Windows hosted Node.js 24.14.1 and Python 3.10.11. Ubuntu 22.04 WSL hosted MongoDB 8.0.23 and Redis 7.4.9. An isolated Python 3.14 environment ran the dependency audit.

## Recovery and verified changes

- Recovered the original master brief and the 29 November shell invocation. npm logs confirm the earlier install, lint and audit completed. Repeated a clean lockfile install.
- Kept the existing tenant model, service boundaries, deterministic analyzer, branding and UI. Added an application detail view with scoped metrics, direct Team and Audit Logs destinations, an active severity breakdown and recent investigation activity. Analytics shows sub-minute response times in seconds.
- Partitioned credential and session rate limits after repeated browser verification surfaced a shared-bucket failure. Fixed complete quoted-value and Basic authorization redaction. Limited live citation validation to the evidence sent to the provider.
- Updated pip and setuptools in the bootstrap. Isolated the Python audit tooling with a patched filelock. Added locked-install, build, launch, readiness, stop and verification commands for Windows.
- Verified the SDK request directly in MongoDB, then compared the same count in the dashboard. Ran the simulated fault, automatic detection and recovery, evidence and runbook retrieval, review, resolution, analytics, audit and archive workflow.
- Added browser assertions for the original five resolutions, the application detail, Team, Audit Logs, investigation output, auth routes, keyboard search and the not-found return path.

| Check                                                | Verified result                                        |
| ---------------------------------------------------- | ------------------------------------------------------ |
| Clean npm install, lint, formatting and typecheck    | Passed                                                 |
| Frontend and backend builds                          | Passed                                                 |
| Vitest unit and component checks                     | 16 passed                                              |
| Live integration                                     | 7 passed                                               |
| Chromium end-to-end                                  | 5 passed                                               |
| Python tests                                         | 11 passed                                              |
| Deterministic AI evaluation                          | 5 of 5                                                 |
| npm and installed Python audits                      | Zero reported known vulnerabilities after tool updates |
| MongoDB, Redis, worker, API, AI and sample readiness | Passed                                                 |
| Compose syntax                                       | Core, sample and monitoring profiles validated         |

## Reproduction

Use the [Windows workflow](../README.md#windows-powershell). On other platforms, start MongoDB and Redis, install the pinned Node and Python dependencies, build, then run `npm start`. See [Testing](TESTING.md) for the individual commands and isolated database settings.

## Release boundaries

The compiled local product is verified in deterministic mode. A separate live Ollama workflow completed an investigation and a cited assistant response. Its labelled cases passed 2 of 5, so live model quality remains open. Hosted model endpoints, Atlas, remote OAuth, SMTP and GitHub webhook delivery still need configuration and target verification. The Docker daemon was unavailable and the AWS deployment was unrun. [AI evaluation](AI_ENGINEERING.md) · [Requirements audit](REQUIREMENTS_AUDIT.md) · [Known issues](KNOWN_ISSUES.md) · [Delivery report](FINAL_DELIVERY_REPORT.md)
