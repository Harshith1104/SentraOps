# Performance

Measured locally on 1 December 2026 with the compiled API, Node.js 24.14.1, Windows, MongoDB 8.0.23 and Redis 7.4.9 in Ubuntu 22.04 WSL, a four-concurrency BullMQ worker, and loopback networking. The load script created a disposable workspace with four authenticated users.

| Workload                                             | Requests | Concurrency | Requests/s |      p50 |      p95 |      p99 | Errors |
| ---------------------------------------------------- | -------: | ----------: | ---------: | -------: | -------: | -------: | -----: |
| Telemetry enqueue, 20 observations per request       |       40 |           4 |     297.39 | 12.00 ms | 16.08 ms | 18.07 ms |      0 |
| Dashboard reads with 800 stored request observations |      120 |           8 |     105.50 | 76.53 ms | 84.67 ms | 88.83 ms |      0 |

All 800 accepted observations appeared in MongoDB-backed dashboard counts after 419.01 ms measured from the start of ingestion. This interval includes HTTP acceptance, queue processing and polling at approximately 250 ms intervals.

```sh
npm run performance
```

The benchmark is a short loopback burst with a small dataset. The current dashboard query includes active incident severity and recent investigation metadata. Sustained rates, larger tenant populations, concurrent provider traffic and cross-region traffic need separate measurement.

## Analytics formulas

- Error rate is HTTP 5xx count divided by observed request count.
- Request availability is the share of observed responses with status below HTTP 500. Empty bins have no availability estimate.
- Average latency is the arithmetic mean of recorded request durations. p95 and p99 use nearest-rank percentiles on the bounded sample.
- MTTA averages detection-to-acknowledgement time for incidents with acknowledgement timestamps.
- MTTR averages detection-to-resolution time for incidents with resolution timestamps.
- Analytics displays durations below one minute in seconds. API and export values remain in minutes.
- Incident trends count records by UTC detection date. Severity distribution and most affected services map the records in the selected window.
- Dashboard telemetry reads at most the latest 30,000 request and resource records. Incident analytics cap at 10,000 records. The UI indicates capped results.
