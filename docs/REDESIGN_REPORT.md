# Sentra Command redesign

The redesign keeps the existing React, Express, MongoDB, Redis and FastAPI architecture. The public entry uses a capture of the running demo. The workspace uses a persistent command strip, a compact metric ledger and contextual inspectors.

| Workspace                    | What changed                                                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Overview and Observability   | Incident watch, scoped health rows, time-range deep links, chart values and an operational timeline with optional error logs |
| Applications and Services    | Searchable registries, a selectable dependency view and direct service detail, telemetry, log and incident links             |
| Logs and deployments         | Scoped filter URLs, structured details, trace navigation, commit metadata and in-scope incident links                        |
| Incident response            | Three-column layout, lifecycle and duration, investigation report, tool activity and cited source inspector                  |
| Knowledge and assistant      | Shared typography and context, grounded sources, safe formatting for code and lists, and retry                               |
| Analytics and administration | Shared ledger and table patterns, actor/resource filters and audit event inspection                                          |
| Demo Lab                     | Simulated worker receipt and links to signals, detected incidents and recovery when the workspace records them               |

| Capture                  | Before                                               | After                                                                                                                                                               |
| ------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landing                  | [Desktop](screenshots/before/landing-1440.png)       | [Desktop](screenshots/after/landing-1440.png)                                                                                                                       |
| Overview                 | [Desktop](screenshots/before/overview-1440.png)      | [Dark](screenshots/after/overview-1440.png) · [Light](screenshots/after/overview-light-1440.png)                                                                    |
| Mobile overview          | [390 × 844](screenshots/before/overview-390.png)     | [390 × 844](screenshots/after/overview-390.png)                                                                                                                     |
| Investigation            | [Desktop](screenshots/before/investigation-1440.png) | [Workstation](screenshots/after/investigation-1440.png)                                                                                                             |
| Operational interactions |                                                      | [Palette](screenshots/after/command-palette-1440.png) · [Log inspector](screenshots/after/log-inspector-1440.png) · [Demo Lab](screenshots/after/demo-lab-1440.png) |

Use the live demo on the local landing page to inspect the overview, service topology, logs, and a full simulated incident. [Workflow guide](UX_WORKFLOWS.md) · [Design system](DESIGN_SYSTEM.md) · [Check results](REGRESSION_TEST_REPORT.md)
