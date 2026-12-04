# Regression test report

Run the hosted local stack on the isolated verification database before the live suites.

| Layer                    | Command                                                                         | Verification                                                                      |
| ------------------------ | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Static checks            | `npm run lint`, `npm run format:check`, `npm run typecheck`                     | Source, formatting and type contracts                                             |
| Production builds        | `npm run build`                                                                 | Express, worker, sample, SDK and Vite                                             |
| Unit and component       | `npm test`                                                                      | 16 tests                                                                          |
| Live integration         | `npm run test:integration`                                                      | 8 tests, including search and signal scope, topology validation and audit filters |
| Chromium                 | `npm run e2e`                                                                   | 6 journeys, including search, log inspector and password visibility               |
| Python                   | `.venv/Scripts/python.exe -m pytest apps/ai-service/tests -q`                   | 11 tests                                                                          |
| Deterministic evaluation | `.venv/Scripts/python.exe tests/ai-evaluation/evaluate.py --mode deterministic` | 5 of 5 labelled cases                                                             |

The Chromium matrix exercises the primary routes on five viewports, dark and light rendering, a complete simulated response and a cited assistant conversation. Service search and lifecycle integration tests cover several cross-workspace and role-denial cases. Additional review focused on error and empty states, narrow rendering and expected return focus. Hosted integrations, sustained worker failures, Firefox, WebKit and screen readers require further verification. [Known issues](KNOWN_ISSUES.md)

The clean lockfile install and `npm audit --audit-level=low` reported zero known vulnerabilities after pinning the Engine.IO client's transitive `ws` to 8.23.1. The installed Python app passed `pip check` and its dependency audit. [ws security advisory](https://github.com/websockets/ws/security/advisories/GHSA-37g9-w4hg-h9qr)

Running the scale benchmark and regression suites within one local rate-limit window surfaced expected HTTP 429 responses. The regression run uses a fresh local stack and runs the live suites sequentially. [Performance workload](PERFORMANCE_OPTIMIZATION_REPORT.md)
