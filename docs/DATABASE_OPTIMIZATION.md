# Database optimization

The local fixture used `node tests/performance/query-plans.mjs` against an isolated `sentra_redesign_*` database. Set `PERF_MONGO_URL` to choose the same database as the benchmark. It runs read-only `executionStats` plans.

| Path                              | Winning index                      | Observed plan                                                                                              |
| --------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Dashboard request/resource sample | `orgId_1_kind_1_at_-1`             | Two index scans merged in timestamp order. 10,000 keys and documents examined for 10,000 returned.         |
| Service-scoped dashboard          | `orgId_1_serviceId_1_kind_1_at_-1` | Same merge, constrained by tenant and service. 10,000 returned and examined in the single-service fixture. |
| Logs page                         | `orgId_1_kind_1_at_-1`             | Ordered index scan and limit. The request-only load fixture has no log rows.                               |
| Trace lookup                      | `orgId_1_traceId_1_at_-1`          | Ordered index lookup. The fixture's synthetic probe had no trace hit.                                      |

The plans supported retaining the current indexes. The measurable bottleneck was duplicate concurrent scans and aggregations on the same scope. The API now shares pending reads, projects only used telemetry fields and groups health counts by database status. Case-insensitive search is bounded by tenant, projection, result limit and deadline.

Deployment-backed staging should measure large tenant histories, multi-application workloads, mixed log and telemetry data, and alternative rollup designs. [Data model](DATABASE_DESIGN.md) · [Performance](PERFORMANCE_OPTIMIZATION_REPORT.md)
