# Performance baseline

3 December 2026 on the local Windows host with Node.js 24.14.1, compiled Express and Vite, MongoDB 8.0.23 and Redis 7.4.9 in WSL. The load harness created isolated workspaces with four users. Production Chromium used a 1440×900 viewport with the cache disabled and local loopback with no artificial throttling.

| API measure               |          800 observations |         10,000 observations |
| ------------------------- | ------------------------: | --------------------------: |
| Enqueue p95               |                  15.71 ms |                    22.60 ms |
| Worker catch-up           |                 419.13 ms |                 1,162.39 ms |
| Dashboard p50 / p95 / p99 | 71.19 / 88.00 / 103.24 ms | 273.68 / 349.96 / 388.93 ms |
| Dashboard throughput      |              108.96 req/s |                 28.06 req/s |
| Enqueue / read errors     |                     0 / 0 |                       0 / 0 |

The fixture sends 40×20 or 50×200 observations with four concurrent writers. It reads the dashboard 120 times with eight concurrent clients. The 800-record p95 differed from the historical 84.67 ms on 1 December. [Historical benchmark](PERFORMANCE.md)

| Browser route |    LCP |   CLS | Encoded JavaScript transferred | Dashboard reads |
| ------------- | -----: | ----: | -----------------------------: | --------------: |
| Landing       | 164 ms | 0.009 |                      333,404 B |               0 |
| Overview      | 400 ms | 0.018 |                      374,993 B |               1 |
| Logs          | 392 ms | 0.047 |                      374,993 B |               0 |

Reproduce with `npm run performance`, `PERF_RECORDS=10000` for the larger run, and `node tests/performance/browser.mjs`. For PowerShell, set `$env:PERF_RECORDS = '10000'` before the larger run. [MongoDB plans](DATABASE_OPTIMIZATION.md) · [Post-redesign results](PERFORMANCE_OPTIMIZATION_REPORT.md)
