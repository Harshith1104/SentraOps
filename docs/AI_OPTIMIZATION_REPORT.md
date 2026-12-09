# AI optimization and workload isolation

## Investigation path

The API checks workspace membership and queues a tenant-scoped job. The existing BullMQ AI consumer has concurrency one and up to two attempts. The separate operations consumer handles telemetry, detection, document indexing and notifications. Membership and cancellation are checked before evidence reads, during model calls and before persisting a result. The worker retains model identity, tool activity and end-to-end elapsed time. Cancellation stops the worker request and prevents later storage. A disconnected client cannot guarantee that a provider has stopped computing.

Agentic planning selects from a read-only allowlist with no model-supplied IDs or tool arguments. The hybrid path includes logs, bounded metrics, environment-scoped health and declared dependencies, relevant deployments, traces and runbooks. The live model selects a direct operational observation or abstains. The report uses the original excerpt, separates the recorded mechanism from its unknown initiating cause, and points to the stored source. Contradicting the same source yields an explicit abstention. FastAPI and Express both validate citations against the supplied records.

Earlier live reports expanded DNS errors into a temporary network cause and memory exhaustion into a leak. The hybrid report now draws the mechanism text from the source. A source can still be incomplete or irrelevant, and selected contradictory records can require review. General causal entailment and multiple independent diagnoses remain open.

## Retrieval

The existing pipeline indexes versioned, normalized chunks. Candidate queries are scoped to the workspace with optional tags and limited to 40. Ranking favors covered body terms, technical identifiers and exact adjacent query terms. It uses title matches and original retrieval position as smaller ranking signals. Current-version filtering and one chunk per document bound the returned context. Vector retrieval remains opt-in and was outside this run.

The four-query lexical benchmark used related distracting documents, a superseded version and a similar document in a separate workspace. Recall@4 stayed at 1.00 and MRR increased from 0.625 to 0.750 on the same fixture. The expected ranks changed from 2, 1, 2, 2 to 2, 1, 2, 1. No stale or foreign source appeared. These results cover a small reused tuning fixture. The earlier exact-term benchmark measured 1.00 Recall@4 and MRR on an easier corpus.

## Local load

Compiled services ran on Windows with MongoDB and Redis in WSL. The dashboard workload issued 120 requests with eight clients in each run. Each workload stored all submitted observations and produced zero HTTP errors.

| Observations | Redesign baseline p95 | Current idle p95 | Current p95 during live AI |
| -----------: | --------------------: | ---------------: | -------------------------: |
|          800 |              27.23 ms |         56.66 ms |                   30.15 ms |
|       10,000 |              57.27 ms |         70.62 ms |                   83.76 ms |

The 800-record test varied by more than 25 ms between runs. The 10,000-record run during live inference was 13.14 ms above the current idle run and 26.49 ms above the redesign baseline. The workload shows that telemetry and dashboard requests remain responsive during inference. It does not isolate the source of the latency difference. Repeated controlled runs are needed to establish a performance regression. The prior 100,000-record workload stored every observation with zero errors and was retained as historical evidence.

A native local Ollama hybrid run completed in 20.288 s and persisted the report. The API rejected a duplicate job, while a separate simulated fault was stored and detected in 327 ms during the investigation. A second live run stored and detected new telemetry in 334 ms, and its dashboard load finished with the AI job still running. That investigation exhausted its two attempts and remained explicitly failed. Both runs used the first source-selection implementation.

The revised verifier persisted a native Ollama payment investigation with a direct cited observation in 18.554 s. A controlled replay showed the checkout investigation exhausted both allowed attempts because the response reached the 240-token budget. The release adapter sends short opaque references, bounds the lists in the model grammar and restores source IDs before validation. Checkout then completed in 6.726 s with a persisted abstention. Duplicate rejection held, telemetry was stored and detected in 331 ms during inference, and cancellation and replacement left both requests cancelled with no report. The sampled dashboard and service reads used tenant-prefixed compound indexes. The 800-record dashboard plan examined 800 documents and returned 800.

The cold 1440×900 Chromium measurement served one landing JavaScript request transferring 122,123 bytes, three bytes above the prior measurement. AI pages retain their authenticated route boundary. No frontend AI dependency was added.

```powershell
npm.cmd run performance
$env:PERF_RECORDS = '10000'
npm.cmd run performance
# With the local stack deliberately configured for Ollama
node tests/ai-evaluation/workflow.mjs
Remove-Item Env:PERF_RECORDS
$env:VERIFY_AI_CANCELLATION = 'true'
node tests/ai-evaluation/workflow.mjs
Remove-Item Env:VERIFY_AI_CANCELLATION
node tests/ai-evaluation/retrieval.mjs
node tests/performance/browser.mjs
```

[Labelled evaluation](AI_EVALUATION_RESULTS.md) · [Historical performance](PERFORMANCE_OPTIMIZATION_REPORT.md) · [Provider setup](AI_ENGINEERING.md)
