# Performance optimization report

## Focused browser recheck · 13 December 2026

On the compiled Windows loopback app, a cold Chromium session at 1440 × 900 transferred **122,399 encoded JavaScript bytes** for the landing in one request. Overview issued one dashboard read. The dashboard and detector paths were unchanged, so the matched API workloads below remain the scale reference. [Browser harness](../tests/performance/browser.mjs)

## Final matched release comparison · 12 December 2026

Both revisions were compiled on the same Windows workstation and ran against the same WSL MongoDB and Redis services with separate databases and queue prefixes. Each sample used a fresh workspace, four ingest clients, eight dashboard readers and 120 dashboard requests. The two samples at each size alternated revision order. No live inference ran during the comparison.

| Observations | `0b2d6f3` dashboard p95 | Release dashboard p95 | Stored per successful run |
| ------------ | ----------------------- | --------------------- | ------------------------- |
| 800          | 30.43–41.55 ms          | 29.15–33.07 ms        | 800/800                   |
| 10,000       | 72.76–75.06 ms          | 53.96–71.85 ms        | 10,000/10,000             |

All eight included runs returned zero HTTP errors. One earlier 10,000-observation repeat stored every record and hit the API's request limit after several back-to-back runs. That attempt returned 62 dashboard HTTP 429 responses and was repeated after the limiter window elapsed. The dashboard query, telemetry ingestion, and operational worker source paths are identical between the compared revisions. The local results provide no basis for reverting or caching those paths. Hosted performance remains unmeasured.

Cold desktop Chromium at 1440 × 900 transferred 122,399 encoded JavaScript bytes in one request for the landing page. The 480, 800 and 1200 px WebP previews weigh 13,944, 33,258 and 59,188 bytes respectively. The repeated adaptive holdout reproduced 8/8 detections and 6/32 normal alerts for the current policy, versus 7/8 and the same 6/32 normal alerts for the confirmation candidate. The release keeps the current policy. [Browser harness](../tests/performance/browser.mjs) · [Detector harness](../tests/performance/anomaly.ts)

## Hyderabad release checkpoint · 12 December 2026

The compiled Windows loopback measured **55.74 ms** at 800 observations and **77.89 ms** at 10,000 with inference idle. The matched repeat after restarting the compiled services measured **49.82 ms** and **68.77 ms**. Each workload used 120 dashboard requests, eight readers and four ingest clients. All observations persisted and every run had zero HTTP errors. These samples were slower than the preceding idle checkpoint and all were below 100 ms. The final cold Chromium landing transferred **122,252 encoded JavaScript bytes**, within three bytes of the preceding checkpoint. This release kept the dashboard query and telemetry ingestion paths in place.

## Adaptive confirmation · 12 December 2026

A frozen workload added 8 fault windows, 32 normal windows and 2 missing windows. The existing adaptive policy detected **8/8** faults and all five episodes at onset, with **6/32** false alerts and precision **0.57**. Confirming moderate deviations against the preceding window detected **7/8** faults and four episodes, with the same **6/32** false alerts and precision **0.54**. The fixed threshold found zero faults and issued zero false alerts. Compute p95 in this short fixture was **0.207 ms** for existing adaptive and **0.256 ms** for confirmation. Production retains the existing policy. [Evaluation harness](../tests/performance/anomaly.ts)

## Zero-cost release checkpoint

The compiled Windows loopback harness used four ingest clients, eight dashboard readers and 120 dashboard requests per workload. At 800 and 10,000 observations, idle dashboard p95 was **23.06 ms** and **66.97 ms**. Both runs stored all observations with zero HTTP errors. The preceding release recorded **29.68 ms** and **64.25 ms** idle, and **59.71 ms** at 10,000 during inference. The comparable idle measurements vary slightly within the local workstation envelope. Cold Chromium landing transferred **122,255 encoded JavaScript bytes** in one request, versus **122,198** in the preceding release.

## Expanded adaptive evaluation

Six simulated workloads cover stable noise, sudden spikes, gradual degradation, an accepted workload shift, missing windows, recovery and repeated faults. The fixed threshold found **3/11** labelled fault windows with **0/33** false alerts. Adaptive found **11/11** with **5/33** false alerts, for precision **0.69** versus **1.00**. Both skipped two missing windows. Adaptive detected all six episodes at onset. Fixed detected three with delays of 0, 0 and 30 seconds. Compute p95 was **0.013 ms** fixed and **0.189 ms** adaptive, excluding queue and database work. The normal workload shift illustrates the false-alert trade-off for an opt-in detector. [Harness](../tests/performance/anomaly.ts)

## Service-scoped release

The compiled loopback runs stored every observation and returned zero errors. Dashboard p95 was 29.68 ms at 800 observations and 64.25 ms at 10,000 with the inference worker idle. The matching 10,000-observation workload reached 59.71 ms p95 during live inference. Each run used 120 dashboard requests, eight readers and four ingest clients. The overlap result establishes concurrent progress. Workstation run-to-run variation can be larger than the observed difference.

The compiled checkout completed in 8.255 s on Ollama. During this run a separate simulated incident was detected in 346 ms while inference was active. The fresh held-out hybrid sample measured 3.271 s p95, and the reviewed two-service sample measured 11.444 s p95. The cold Chromium landing transferred 122,198 encoded JavaScript bytes in one request.

The matched adaptive comparison used 120 requests per 30-second window, a fixed history of nine windows and identical labels for both detectors. Across eight simulated windows, fixed versus adaptive precision was 1.00 versus 1.00, recall was 0.33 versus 1.00, and false alerts were zero for both. The first fault was detected after 60 seconds by the fixed threshold and in its first labelled window by the adaptive detector. Compute p95 was 0.0151 ms and 0.0563 ms, excluding database and queue time. These controlled results depend on the chosen workload and require validation under variable production traffic.

```powershell
npx.cmd tsx tests/performance/anomaly.ts
```

## Cloud candidate

The compiled Windows/WSL loopback run used the same 120 dashboard requests, eight readers and four ingest clients per workload. At 800 observations dashboard p50/p95/p99 were 18.05/23.52/26.01 ms. At 10,000 they were 46.83/59.64/59.89 ms. All observations were stored with zero HTTP errors. The prior handover run measured 24.05 ms and 54.29 ms p95 respectively. Local variation remains visible and no dashboard query or cache change was justified. Direct OTLP is a separate entry point. The existing request and dashboard workload did not require a repeat of the prior 100,000-observation benchmark.

After correcting the Python 3.10 deadline, the native checkout overlap run stored all 10,000 records with zero errors and measured 60.50 ms dashboard p95. Operations detected a separate simulated fault in 333 ms while the analysis was running. The live checkout itself completed in 7.437 s.

Adaptive latency uses a capped indexed history only when a workspace selects the method. It processes each sampled request once when assigning windows and then sorts the window durations for exact p95. The current and historical windows stay disjoint. The lexical retrieval fixture measured 7.36 ms p95 across four queries. [Adaptive detector](RELIABILITY.md) · [Retrieval benchmark](AI_EVALUATION_RESULTS.md)

## 10 December 2026 release verification

The compiled local harness used the same simulated tenants, four ingest clients, eight concurrent readers and 120 dashboard requests as the prior run. Both 10,000-observation cases used the same database and workload code in fresh workspaces. The Ollama case paired the load with a live checkout investigation.

| Workload               | Stored |      p50 |      p95 |      p99 | HTTP errors |
| ---------------------- | -----: | -------: | -------: | -------: | ----------: |
| Idle, 800              |    800 | 16.25 ms | 24.05 ms | 25.19 ms |           0 |
| Idle, 10,000           | 10,000 | 43.12 ms | 54.29 ms | 54.59 ms |           0 |
| Ollama overlap, 10,000 | 10,000 | 51.63 ms | 59.79 ms | 59.88 ms |           0 |

The Nvidia sampler recorded 378 MiB GPU memory before Ollama and a peak of 5,168 MiB during the live workflow. GPU utilization reached 100%. The model runner used up to 1,302 MiB working set and accrued 12.17 CPU seconds between its first and last process samples. A prior local API-only load captured 2.578 CPU seconds across 3.204 seconds of wall time, with RSS moving from 131.5 to 344 MiB. These are local snapshots with different sampling scopes. They do not isolate model contention from other causes.

The previous 102.61 ms overlap remains part of the measured range. The repeat fell within the target without changing dashboard queries, caching or model behavior. Database explain already found indexed capped reads. Frontend traces observed one or two live dashboard reads and the existing workspace event coalescing remains in place. These results do not justify adding stale read caches or changing exact aggregation.

The final built landing page transferred **122,130 encoded JavaScript bytes** in one request. Unthrottled Chromium with the cache disabled measured 124 ms LCP and zero layout shift on that page.

## Engineering expansion · 9 December 2026

The native compiled stack used the existing load harness with a fresh simulated workspace per run, four ingestion clients and eight dashboard readers across 120 reads. The matched pairs used the same Windows/WSL machine and query mix. The provider overlap intentionally used shared local resources.

| Workload                         | Observations stored | Dashboard p50 |       p95 |       p99 | Request errors |
| -------------------------------- | ------------------: | ------------: | --------: | --------: | -------------: |
| Redesign baseline, 800           |                 800 |      19.68 ms |  27.23 ms |  33.13 ms |              0 |
| Expansion idle A, 800            |                 800 |      18.37 ms |  36.42 ms |  40.23 ms |              0 |
| Expansion idle B, 800            |                 800 |      18.33 ms |  27.00 ms |  27.19 ms |              0 |
| Redesign baseline, 10,000        |              10,000 |      49.26 ms |  57.27 ms |  61.08 ms |              0 |
| Expansion idle A, 10,000         |              10,000 |      55.71 ms |  67.94 ms |  69.50 ms |              0 |
| Expansion idle B, 10,000         |              10,000 |      48.39 ms |  61.03 ms |  63.48 ms |              0 |
| Expansion Ollama overlap, 10,000 |              10,000 |      68.33 ms | 102.61 ms | 107.98 ms |              0 |

The corresponding ingestion p95 values for the four idle runs were 14.83, 9.09, 15.29 and 16.44 ms. The Ollama overlap reached 66.71 ms ingestion p95 and exceeded the 100 ms dashboard target. The 10,000-observation dashboard explain examined 10,000 documents with the existing tenant/kind/time index and took 17 ms inside MongoDB. Earlier same-session baseline repeats reached 57.58 ms idle at 10,000. The difference between the idle and overlapping runs is consistent with shared-machine contention. These runs lack synchronized CPU and memory profiles across every process and cannot attribute a precise cost to model execution. The isolated operations worker still stored and detected a separate simulated fault in 341 ms while the investigation was running.

With four clients and 32 reads per endpoint, a one-span trace took **15.28 ms** p95, the demo 24-hour objective took **15.92 ms**, and the three-event replay took **18.67 ms**, all with zero errors. The Replay request query used the existing service/kind/time index and examined 1,201 records out of 10,000 in 5 ms, including the cap sentinel. Impact graph traversal and cycle detection take O(V + E), apart from sorting and bounded path output. A replay with R request observations and E displayed events takes O(R + E log E), and cursor state is computed once per refreshed result. Trace parent indexing is linear, and displayed intervals use a sort and merge. See the [architecture](ARCHITECTURE.md).

Landing JavaScript was **122,131 encoded bytes**, up five bytes from the redesign run. An unthrottled cold Chromium check measured 124 ms landing LCP, zero CLS and one JavaScript resource. Overview used 314,596 JavaScript bytes and two dashboard reads on this run. A preceding run issued one dashboard read. Lighthouse 13.6.0 mobile measured **96 performance**, **100 accessibility**, **2.71 s LCP**, **0.011 CLS** and **61 ms** Total Blocking Time. The prior 100,000-observation test remains the scale reference. The expansion reuses the request write path and did not require another scale run.

Reproduce with `npm run performance`, `node tests/performance/expansion.mjs`, `node tests/performance/query-plans.mjs` and `node tests/performance/browser.mjs`. Set `PERF_RECORDS=10000` for the larger load. Space repeated pairs so each finishes within its IP quota. For query plans against the expansion fixture, set `PERF_MONGO_URL=mongodb://127.0.0.1:27017/sentra_expansion_verify`.

## Sentra Command redesign baseline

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
