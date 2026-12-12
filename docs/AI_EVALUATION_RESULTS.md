# Investigation evaluation results

## Deployment-cycle replay · 13 December 2026

The unchanged AI pipeline on compiled local services and Ollama `qwen2.5-coder:7b` passed **5/5** on a replay of the previously frozen persisted release holdout. The job retrieved and matched **7/7** mechanisms with **5/5** valid citations and structures, zero unsupported hypotheses, and one expected abstention. End-to-end median was **7.326 s** and p95 was **13.793 s**, including polling. The deterministic fixture passed **5/5** separately. The frozen 20-case first-pass result below remains historical.

The same 25 labelled local retrieval queries yielded Recall@4 of **0.60** lexical, **0.96** MiniLM and **0.92** hybrid, with MRR@4 of 0.490, 0.893 and 0.750 respectively. All three returned zero foreign or superseded hits and zero unavailable requests. Semantic ranking remains the default when local embeddings are enabled. [Persisted runner](../tests/ai-evaluation/persisted-pipeline.mjs) · [Retrieval fixture](../tests/ai-evaluation/local-semantic.ts)

## Final release · 12 December 2026

The release keeps `846138f`'s bounded three-service analysis and adds one same-service follow-up when the first response leaves an independent attributed observation unresolved. It rechecks tentative contradictory classifications and withholds successful health checks that contain no failure mechanism. Reports continue to quote only verified source excerpts. MiniLM remains the default when local embeddings are enabled. Lexical fallback and explicit hybrid retrieval remain available.

The matched development replay used five reviewed cases from the earlier persisted fixture on both revisions, with the same local Ollama `qwen2.5-coder:7b` model and compiled telemetry, queue, and persistence path. The fresh holdout was evaluated separately. End-to-end times below include ingestion, detection, retrieval, inference, and polling for the persisted result.

| Persisted workload         | Strict passes | Mechanisms matched | Valid citations and structure | Unsupported hypotheses | p50 / p95           |
| -------------------------- | ------------- | ------------------ | ----------------------------- | ---------------------- | ------------------- |
| Matched baseline `846138f` | 2/5           | 9/11               | 5/5                           | 1                      | 8.290 s / 11.031 s  |
| Matched release            | 5/5           | 11/11              | 5/5                           | 0                      | 10.101 s / 10.210 s |
| Fresh release holdout      | 5/5           | 7/7                | 5/5                           | 0                      | 8.258 s / 10.072 s  |

Both matched three-service cases passed on each revision. The release holdout passed a third three-service case, two same-service mechanisms, a repeated mechanism, one successful follow-up probe, and the expected abstention. The two release runs retrieved all labelled mechanisms. The local dashboard still uses the same bounded detection policy. [Frozen holdout](../tests/ai-evaluation/persisted-release-holdout.json) · [Persisted runner](../tests/ai-evaluation/persisted-pipeline.mjs)

The final supplied-evidence pipeline `ce677c5926ad` passed **20/20 on its first pass**, with 25/25 mechanisms, 20/20 citation and structure checks, 5/5 expected abstentions, and no provider errors, timeouts, or fallbacks. Its p50 was 2.054 s and p95 was 3.786 s. An earlier candidate first pass was 18/20 with one provider HTTP error and one unsupported unattributed trace. The final pipeline bounds the follow-up to observations attributed to the same service. A separate preflight on the workstation's default Ollama process failed because its CUDA runner terminated. The compared runs used a separate local Ollama process with pinned CUDA host allocation disabled. The deterministic evaluation passed **5/5**. All evaluation data was simulated. Exact source verification and these labelled outcomes measure provenance and fixture-level diagnostic correctness.

## Bounded three-service review · 12 December 2026

The six reviewed development cases passed **6/6** with **9/9** mechanisms. Both earlier partial cases completed. The separate, frozen 12-case fixture ran through compiled telemetry ingestion, detection, retrieval, graph context, Ollama, and MongoDB persistence. It passed **9/12**, with **16/16** labelled mechanisms retrieved, **14/16** identified, **12/12** valid citation and structure checks, and **3/3** appropriate abstentions. The foreign-workspace evidence request was denied. There were no provider failures, timeouts, or fallbacks.

Both three-service cases passed. Two same-service cases stopped at a partial diagnosis. The contradictory case contained one unsupported additional hypothesis even though its citation was valid. This is the distinction between evidence provenance and diagnostic correctness. End-to-end p50 and p95 were **8.288 s** and **15.595 s**. [Fresh fixture](../tests/ai-evaluation/persisted-fresh-dec12.json) · [Resumable runner](../tests/ai-evaluation/persisted-pipeline.mjs)

The existing 20-case supplied-evidence regression passed **19/20** with one provider HTTP error. The affected case passed in an isolated retry at the same pipeline fingerprint (`9e3659ede79e`). First-pass and retry results are retained separately.

## Local retrieval and persisted pipeline · 10 December 2026

The real MongoDB retrieval code ran the same 25 labelled paraphrases in rotated strategy order. The fixture included unrelated records, a superseded version and a foreign workspace. Ollama `all-minilm:22m` supplied 384-dimensional embeddings. No strategy returned foreign or superseded hits.

| Strategy           | Recall@4 | Precision@4 | MRR@4 | p95      |
| ------------------ | -------- | ----------- | ----- | -------- |
| Lexical            | 0.60     | 0.15        | 0.490 | 3.68 ms  |
| Local semantic     | 0.96     | 0.24        | 0.893 | 25.36 ms |
| Hybrid rank fusion | 0.92     | 0.23        | 0.770 | 20.42 ms |

Warm indexing of 27 chunks took 909 ms. The Node process gained about 26.7 MiB RSS, including its connections and working data. The separate Ollama process is outside that measurement. A preliminary run had four semantic timeouts at a 1.6 s query deadline. The rotated repetition at 2.5 s recorded no unavailable requests. [Retrieval fixture](../tests/ai-evaluation/local-semantic.ts)

The persisted evaluation registered services, ingested telemetry, detected incidents and ran hybrid investigations through the compiled API and dedicated worker. The first run retrieved **9/9** labelled mechanisms and matched **7/9**, with **2/6** strict passes and **6/6** structurally valid citations. It cited a generic cascading symptom and an instruction-bearing log as mechanisms, and missed a mechanism in both the single-service and three-service cases. These six cases are development examples after review. [Persisted pipeline fixture](../tests/ai-evaluation/persisted-pipeline.mjs)

The investigation verifier now withholds instruction-like records and bare HTTP outcomes from mechanism claims. The reviewed six-case replay passed **4/6**, including appropriate abstention on the instruction-bearing fixture. It still matched **7/9** mechanisms from **9/9** retrieved. All six had valid stored citations, with zero unsupported claims under the rubric, provider failures, timeouts or fallbacks. Worker p50 was **4.334 s** and p95 **5.506 s**. The same-service and three-service cases remain partial.

The unchanged frozen 20-case fixture replayed at pipeline `27f94b7fcf45`. It reproduced **20/20**, **10/10** complete multi-fault cases and **5/5** expected abstentions at **3.441 s p95**. This is a regression replay of the previous fixture.

```powershell
$env:LOCAL_EMBEDDING_MODEL = 'all-minilm:22m'
npx.cmd tsx tests/ai-evaluation/local-semantic.ts
# With the compiled Ollama-enabled stack running
$env:PERSISTED_AI_OUTPUT = '.runtime/persisted-ai-current.json'
node tests/ai-evaluation/persisted-pipeline.mjs
```

## Service-scoped hybrid · 10 December 2026

Both relevant logs fit within the original input budget in the reviewed multi-fault cases. Four failures selected only one of the two mechanisms and one abstained entirely. Independent selection over two attributed service groups preserves supported hypotheses even when the other group abstains.

| Synthetic set                                             | Passes | Mechanisms | Complete and partial multi-fault | Appropriate and incorrect abstentions | p50 / p95        |
| --------------------------------------------------------- | ------ | ---------- | -------------------------------- | ------------------------------------- | ---------------- |
| Frozen Python 3.10 regression before service partition    | 15/20  | 16/22      | 2/7 complete, 4 partial          | 5/5 appropriate, 1 incorrect          | 1.632 / 3.210 s  |
| Same seven multi-fault cases, reviewed development replay | 7/7    | 14/14      | 7/7 complete, 0 partial          | 0 expected, 0 incorrect               | 3.188 / 11.444 s |
| Fresh service-partition holdout                           | 20/20  | 25/25      | 10/10 complete, 0 partial        | 5/5 appropriate, 0 incorrect          | 1.909 / 3.271 s  |

The fresh Ollama `qwen2.5-coder:7b` run on Python 3.10 used pipeline `b7499012cbe9` and dataset digest `712efc4bcb4f`. Diagnostic coverage was 15/20, with all 15 expected diagnoses passing. All 20 outputs passed citation and structure validation. The rubric found zero unmatched hypotheses, and the run recorded zero provider failures, timeouts or fallbacks. Ollama supplied 11,601 input and 731 output tokens. The seven-case development replay used 5,560 input and 342 output tokens, with all seven citations and structures valid and zero errors, timeouts or fallbacks.

Pipeline `f8a87b7eb530` keeps contradictory records attached to their own attributed service when only one service has a supported mechanism. The frozen 20-case regression repeated all diagnosis, citation, structure, abstention and usage totals, with 1.946 s p50 and 3.589 s p95. It had zero provider failures, timeouts and fallbacks.

The new sample includes simultaneous failures, cascading symptoms, contradictory records, misleading changes and instructions embedded in untrusted evidence. The fixture supplies explicit operational observations. Live retrieval, ambiguous attribution and production accuracy require separate measurements. Two service groups and a shared deadline bound model work. The latency for the reviewed set shows the cost of the second call.

The matched lexical API run preserved Recall@4 of 1.00, precision@4 of 0.25 and MRR of 0.75 across four labelled queries, with 9.92 ms p95 and zero superseded or foreign results. Earlier lexical ranking on the same queries recorded MRR of 0.625. Service and environment tag matching and reciprocal rank fusion are covered by unit tests. Live Atlas semantic retrieval still requires an authorized index and embedding endpoint.

```powershell
.venv/Scripts/python.exe tests/ai-evaluation/evaluate.py --mode live --configuration hybrid --dataset tests/ai-evaluation/service-partition-heldout.json --output .runtime/partition-fresh-hybrid.json
```

## Cloud candidate evaluation · 10 December 2026

The Python 3.10 deadline correction was replayed with identical prompts, provider settings, fixtures and labels at pipeline `016c94b53ae5`. It reproduced 15/20 passes, 16/22 mechanisms, 2/7 complete multi-fault cases and 5/5 expected abstentions. The run retained 20/20 valid citations and output shapes, with 1.632 s p50 and 3.210 s p95. The native checkout investigation separately completed and persisted in 7.437 s. Both cancellation records remained cancelled without a report. The original aggregate remains below under its original fingerprint.

The frozen local Ollama `qwen2.5-coder:7b` run at pipeline `81eafdf2a967` passed **15/20** fresh synthetic cases. It made 14 diagnoses, of which 10 fully met the rubric, and matched **16/22** individual mechanisms with their labelled references. Two of seven multi-fault cases identified both required mechanisms. All five expected abstentions passed. One mechanism case incorrectly abstained. All 20 outputs had valid structure and citations. The synthetic rubric rejected zero extra hypotheses in the hybrid run. Nearest-rank latency was 1.791 s p50 and 3.528 s p95. The provider reported 8,528 input and 546 output tokens, including measured follow-up usage. There were zero provider errors, timeouts or fallbacks. The local provider incurred no billed API usage.

The strict evaluator requires a different source-backed hypothesis for each labelled mechanism and scores omitted candidates in the original denominator. Exact source linkage and the synthetic rubric do not establish semantic entailment or a general hallucination rate. A previous 20-case sample passed 14/20 with zero fully correct multi-fault cases. Its six multi-fault cases remained 0/6 when replayed as validation with the follow-up enabled. The two samples have different cases. The earlier autoscaler, CPU-cap and mixed-timing development rerun passed one of three. [Frozen validation and final cases](../tests/ai-evaluation/cloud-final-heldout.json)

The four common final case positions were 1, 8, 10 and 17. Hybrid passed 3/4 at 1.90 s p95, standalone passed 1/4 at 20.18 s, RAG using supplied fixture evidence passed 2/4 at 21.32 s, and the agentic fixture passed 2/4 at 27.22 s. These runs compare model output and evidence contracts. The agentic fixture does not execute the live workspace tool planner. The RAG fixture does not measure retrieval ranking.

The separate local retrieval harness repeated four noisy queries against current, stale and foreign documents. Lexical Recall@4 was 1.00, precision@4 was 0.25 with one labelled relevant document per query, and MRR was 0.75. API p95 was 7.36 ms and the returned text total ranged from 142 to 153 characters per query. No superseded or foreign result appeared. The vector fusion unit test checks cross-branch agreement and deduplication. Live Atlas semantic execution remains unverified.

```powershell
.venv/Scripts/python.exe tests/ai-evaluation/evaluate.py --mode live --configuration hybrid --dataset tests/ai-evaluation/cloud-final-heldout.json --output .runtime/cloud-ai-final-hybrid.json
```

## 10 December 2026 release verification

The unchanged Ollama hybrid configuration passed **3/4** fresh synthetic mechanism cases at positions 25, 27, 29 and 32. It answered three correctly and abstained on the connection-pool case with mixed trace and release timing. All four outputs had valid structure and citations. There were no provider failures, timeouts or fallbacks. Nearest-rank p95 was **1.893 s**, with 1,087 input and 97 output tokens. All four cases expected a mechanism, so this sample included zero expected abstentions. It used the same pipeline fingerprint `1bb9973f6448`.

The prior CPU-cap miss at position 26 reproduced as a development run. The supplied log records Linux quota throttling and leaves its code-level trigger open. The model selected no supporting observation even though the operational mechanism was present. The new missed case also supplied a direct observation and a distractor in one log. These results indicate a coverage limitation in source selection. The model pipeline remained frozen.

The separate compiled Ollama workflow took **11.379 s**, persisted its report, and stored and detected a separate simulated fault in **324 ms** while AI was running. The 10,000-observation load finished during the investigation. Cancellation and its replacement remained cancelled with no report. [Matched workloads](PERFORMANCE_OPTIMIZATION_REPORT.md)

```powershell
.venv/Scripts/python.exe tests/ai-evaluation/evaluate.py --mode live --configuration hybrid --dataset tests/ai-evaluation/heldout-release.json --case 25 --case 27 --case 29 --case 32 --output .runtime/handover-fresh-hybrid.json
```

## 9 December 2026 verification

On the existing frozen pipeline `1bb9973f6448`, the deterministic comparison again passed **5/5** with 4/4 expected mechanisms and 1/1 appropriate abstention. The live Ollama hybrid passed **3/4** fresh mechanism cases at positions 24, 26, 28 and 31. It answered three correctly and abstained on the CPU-cap case. All four responses had valid structure and citations. There were zero provider failures, timeouts or fallbacks, 1,078 input tokens, 97 output tokens and 1.674 s p95. This sample contained no expected abstentions. The earlier compact release sample below keeps its two abstention checks and separate denominator.

Development position 19 reproduced the autoscaler failure. Its provided log directly describes an admission rejection due to namespace quota, yet the model chose no supporting observation. The accepted output was a structured abstention with no transport or schema failure. The run kept the pipeline frozen and did not tune on missed sample labels.

The compiled checkout workflow persisted a real Ollama report in 11.783 s from 16 supplied evidence entries and seven read-only tools. The report correctly quoted a 1,216 ms request span and left the initiating cause open. This workflow established provider execution and exact source linkage. The span describes a symptom, so the run adds no successful root-cause diagnosis to the rubric. A duplicate investigation was denied, cancellation and its replacement stayed cancelled without persisted reports, and a separate simulated incident was stored and detected during inference. [Performance under inference](PERFORMANCE_OPTIMIZATION_REPORT.md)

Reproduce the four fresh cases on the running local AI service using the same model, 75-second provider timeout and service authentication.

```powershell
.venv/Scripts/python.exe tests/ai-evaluation/evaluate.py --mode live --configuration hybrid --dataset tests/ai-evaluation/heldout-release.json --case 24 --case 26 --case 28 --case 31 --output .runtime/expansion-fresh-hybrid.json
```

## 8 December 2026 verification

Verified locally on 8 December 2026 with Ollama 0.21.2 and the installed `qwen2.5-coder:7b` model on an NVIDIA RTX 3050 laptop GPU with 6 GB of VRAM. All fixture telemetry is simulated. The release corpus adds 18 development and 32 originally held-out scenarios to the original five and the eight previously reviewed cases. The comparison used four common cases and an eight-case extended hybrid sample. A second frozen pipeline ran ten cases after a conflict-handling fix. The release pipeline uses compact provider-side references and ran on six fresh mechanism cases plus two previously evaluated abstention cases. The offline configurations ran on supplied evidence. Their scores do not measure the live planner or retrieval ranking.

## Recorded comparison

| Configuration and sample                 | Passed / attempted | Mechanism cases passed | Answered | Appropriate abstentions | Structured / valid citations |     p95 |
| ---------------------------------------- | -----------------: | ---------------------: | -------: | ----------------------: | ---------------------------: | ------: |
| Deterministic original fixtures          |                5/5 |                    4/4 |      4/5 |                     1/1 |                          5/5 | 0.38 ms |
| Original Ollama, historical title rubric |                2/5 |                      — |        — |                       — |                            — | 35.10 s |
| Standalone LLM, common sample            |                4/4 |                    2/2 |      2/4 |                     2/2 |                          4/4 | 19.99 s |
| LLM with RAG, common sample              |                4/4 |                    2/2 |      2/4 |                     2/2 |                          4/4 | 18.24 s |
| Agentic fixture, common sample           |                4/4 |                    2/2 |      2/4 |                     2/2 |                          4/4 | 22.03 s |
| Source-selection hybrid, common sample   |                4/4 |                    2/2 |      2/4 |                     2/2 |                          4/4 |  8.60 s |
| Source-selection hybrid, extended sample |                7/8 |                    4/5 |      4/8 |                     3/3 |                          7/8 |  8.60 s |
| Hybrid after conflict handling           |              10/10 |                    8/8 |     8/10 |                     2/2 |                        10/10 |  2.02 s |
| Release hybrid with compact references   |                7/8 |                    5/6 |      5/8 |                     2/2 |                          8/8 |  1.96 s |

The common subset is one-based fixture positions 1, 3, 4 and 6. The extended sample adds 9, 14, 22 and 30. Submitted provider requests contain incident context and evidence. Expected mechanisms, citations and abstention labels remain evaluator-side. A pass requires the fixture mechanism, labelled supporting records and required applicable runbook, or an expected abstention. Valid citations and structure count against all attempts. Coverage counts investigated reports. Accuracy among answered cases was 4/4 on the extended hybrid sample and 2/2 for each live configuration on the common sample. The extended hybrid produced one invalid result and zero incorrect abstentions, timeouts or deterministic fallbacks. Each live common run produced zero failures, timeouts or fallbacks.

Provider usage for standalone, RAG, agentic, extended hybrid, conflict-handling hybrid and release hybrid was 3,169/895, 3,241/890, 3,245/903, 1,961/184, 2,775/260 and 2,178/195 input/output tokens respectively. Local inference used no billed provider API. Latencies include failures and use nearest-rank p95. The release run produced 5/5 correct answered cases, one incorrect abstention on the autoscaler mechanism and zero errors, timeouts or fallbacks. It reached the numeric mechanism and structure targets on this small sample. Different case mixes and warmup order limit latency comparisons.

The original expanded fixture runs returned standalone 1/5, RAG 2/5, agentic 3/5 and hybrid 1/5. The recovered refined hybrid run completed its five attempts at 2/5 and 50.36 s p95. The old eight-case held-out file returned 8/8 under a permissive lexical rubric. Human review found the unsupported DNS and memory-leak explanations. These cases now serve as development examples. The benchmark endpoint retains the historical results with their rubric labels.

In the extended source-selection run, fixture 22 combined a schema mismatch and a separate DNS failure in one log. A targeted replay reproduced Ollama selecting that single source as both support and contradiction. The updated verifier returned a valid abstention on replay. The fixture expected a diagnosis, so that abstention remains a rubric failure. Fixture 22 is a reviewed development case. Its original corpus position stays frozen for reproduction and it was excluded from both later samples.

A controlled replay of the separate live checkout simulation showed that both attempts exhausted the 240-token selection budget. The release adapter uses short evidence references and revalidates their mapping before storage. The release sample used the same 240-token bound. Its frozen pipeline fingerprint starts with `1bb9973f6448`. The two reused abstention cases were included as regression checks and did not guide the compact-reference change.

The mechanism rubric combines an expected phrase and required source IDs. It cannot provide a general semantic-support or hallucination rate. Review of the initial comparison showed that all four accepted extended hybrid diagnoses directly quoted the observed mechanism. The standalone common results overgeneralized blocked partner callbacks into service unavailability in one answer. No unauthorized tool executed in the mocked allowlist and tenant-isolation tests. The supplied-evidence comparison alone cannot establish tool safety. [Verifier and retrieval](AI_OPTIMIZATION_REPORT.md)

## Reproduce and resume

Set up the local provider using the [provider guide](AI_ENGINEERING.md). Run the comparison against the local private AI service with its matching `AI_SHARED_SECRET`.

```powershell
$python = '.venv/Scripts/python.exe'
& $python tests/ai-evaluation/evaluate.py --mode deterministic --configuration agentic --output .runtime/recheck-deterministic.json
$common = '--case','1','--case','3','--case','4','--case','6'
foreach ($mode in 'standalone','rag','agentic','hybrid') {
    & $python tests/ai-evaluation/evaluate.py --mode live --configuration $mode --dataset tests/ai-evaluation/heldout-release.json @common --output ".runtime/recheck-$mode.json"
}
$release = '--case','15','--case','16','--case','17','--case','18','--case','19','--case','20','--case','21','--case','23'
& $python tests/ai-evaluation/evaluate.py --mode live --configuration hybrid --dataset tests/ai-evaluation/heldout-release.json @release --output .runtime/release-hybrid-compact.json
node tests/ai-evaluation/retrieval.mjs
```

The evaluator atomically saves `<output>.progress.json` after each case and skips matching completed attempts. Model, provider, timeout, pipeline, dataset, case selection and evaluator digests must match. Reuse the exact command to resume, or add `--retry-failed` to replace only provider errors. A nonzero exit can mean the evaluation finished with a failed rubric. Inspect the artifact's completion state and use a new path after changes to the fingerprint. `docs/ai-benchmarks.json` is the sanitized artifact displayed in Sentra Command. Raw reports and local inference logs live in ignored `.runtime/`.
