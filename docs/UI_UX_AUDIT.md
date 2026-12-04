# Baseline UI and UX audit

On 3 December 2026 the compiled baseline passed five Chromium journeys. The source snapshot and before captures preceded the redesign. [Before screenshots](screenshots/before/)

| Surface           | Observed friction                                                                                          | Redesign response                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Public entry      | The landing visual illustrated an abstract workflow and the account form lacked a visibility toggle        | Actual console capture, editorial typography and accessible password visibility                                     |
| Overview          | Five equally weighted cards and a donut preceded incident details                                          | One metric ledger, severity-ranked incident watch alongside the chart, service health rows and operational timeline |
| Global navigation | Palette used the first page of incidents plus a downloaded application list and offered no arrow shortcuts | Debounced server search, keyboard selection and session recent resources                                            |
| Services          | Registry table gave no dependency information and a direct link opened a panel below the entire table      | Configured dependency view, search and a drawer for selected services                                               |
| Logs              | Structured details expanded inside a wide table and service filters could diverge from the URL             | Compact table, URL-based filters and an inspector with trace and copy actions                                       |
| Investigations    | Incident context, timeline and evidence were spread across stacked panels                                  | Three-column workstation with persistent context and a source inspector                                             |
| Demo Lab          | Controls acknowledged queue submission and sent engineers to a general incident list                       | Worker state and direct incident or recovery links when applicable                                                  |

The existing integrations, roles, reports and analysis modes provided the baseline for the redesign. [Interaction inventory](INTERACTION_INVENTORY.md)
