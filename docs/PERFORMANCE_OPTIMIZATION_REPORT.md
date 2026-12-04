# Performance optimization report

The compiled loopback benchmark used a fresh synthetic workspace for each run, four enqueue clients and eight concurrent dashboard readers. Each dashboard read used the same tenant and filters within its workload. [Baseline and commands](PERFORMANCE_BASELINE.md)

| Measure              |   800 before |    800 after | 10,000 before | 10,000 after |
| -------------------- | -----------: | -----------: | ------------: | -----------: |
| Dashboard p50        |     71.19 ms |     19.68 ms |     273.68 ms |     49.26 ms |
| Dashboard p95        |     88.00 ms |     27.23 ms |     349.96 ms |     57.27 ms |
| Dashboard p99        |    103.24 ms |     33.13 ms |     388.93 ms |     61.08 ms |
| Dashboard throughput | 108.96 req/s | 377.49 req/s |   28.06 req/s | 162.01 req/s |
| Worker catch-up      |    419.13 ms |    357.66 ms |   1,162.39 ms |    736.34 ms |
| Observations stored  |          800 |          800 |        10,000 |       10,000 |
| Request errors       |            0 |            0 |             0 |            0 |

Dashboard p95 fell by 69% at 800 observations and 84% at 10,000. The API shares simultaneous requests in the same tenant and scope and drops the promise when work completes. The measured improvement applies to concurrent readers of identical scopes. Ingestion latency varies between runs and uses the same queue path.

Frontend changes defer charts to the routes that need them, defer authentication form validation code, drop the public animation runtime and use responsive WebP captures. Logs still render server pages of 35. Dashboard error logs load on request. RTK Query invalidation keys include the organization.

| Route         | Encoded JavaScript before → after | LCP before → after | CLS before → after |
| ------------- | --------------------------------: | -----------------: | -----------------: |
| Landing       |               333,404 → 122,126 B |       164 → 128 ms |      0.009 → 0.000 |
| Overview      |               374,993 → 310,413 B |       400 → 128 ms |      0.018 → 0.027 |
| Logs Explorer |               374,993 → 191,830 B |        392 → 96 ms |      0.047 → 0.067 |

The headless Chromium comparison used a cold cache, 1440×900 and unthrottled loopback. The overview issued one dashboard read in both builds. Overview and Logs layout shift rose but stayed below 0.1. Reproduce with `node tests/performance/browser.mjs`.

Lighthouse 13.6.0 in its simulated mobile preset measured 96 performance, 100 accessibility, 2.71 s LCP, 0.011 CLS and 30 ms Total Blocking Time. The simulated desktop preset measured 100 performance, 100 accessibility, 0.57 s LCP and 0.001 CLS. Mobile LCP was 0.21 s above the 2.5 s target. INP requires an interaction measurement and was unmeasured in these navigation audits.

```powershell
$env:CHROME_PATH = node -p "require('playwright').chromium.executablePath()"
npx --yes lighthouse@13.6.0 http://127.0.0.1:5173/ --quiet --only-categories=performance,accessibility --chrome-flags=--headless --output=json --output-path=.runtime/lighthouse-mobile.json
npx --yes lighthouse@13.6.0 http://127.0.0.1:5173/ --quiet --preset=desktop --only-categories=performance,accessibility --chrome-flags=--headless --output=json --output-path=.runtime/lighthouse-desktop.json
```

An additional run submitted 100,000 simulated observations across four applications and eight services through the ingest API. All records appeared in scoped service counts after 5.61 s. With 120 dashboard reads and eight clients the p95 was 119.12 ms with zero enqueue or read errors. The unfiltered dashboard returns its latest 30,000-observation sample, while the scale harness verifies the full total from service-scoped counts. Reproduce with `$env:PERF_RECORDS = '100000'; npm run performance` on the isolated Windows stack.

Sustained traffic, mixed concurrent read scopes and production interaction timing remain open. [Query plans](DATABASE_OPTIMIZATION.md) · [Complexity](ALGORITHMIC_COMPLEXITY_AUDIT.md)
