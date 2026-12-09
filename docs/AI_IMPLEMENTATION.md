# AI implementation checkpoint

This is the historical 4 December checkpoint. The release verifier, final results and revised standing of the original eight cases are recorded in [AI optimization](AI_OPTIMIZATION_REPORT.md) and [AI evaluation results](AI_EVALUATION_RESULTS.md).

The 4 December 2026 work extends Sentra Command's existing investigation workstation. Provider mode and investigation configuration are recorded separately. The default local provider is deterministic.

## Configuration comparison

| Configuration | Evidence workflow                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------- |
| Standalone    | Incident context, operational logs and request metrics without runbook retrieval                  |
| RAG           | The same bounded operational context plus retrieved current runbooks                              |
| Agentic       | Eight allowlisted read tools including traces, deployments, health and similar resolved incidents |
| Hybrid        | Agentic collection followed by live report generation and exact operational excerpt verification  |

These configurations use bounded orchestration. Models have no database credentials or write tools. The hybrid verifier checks source membership and quoted excerpts and withholds hypotheses lacking operational quotations or citing aggregate metrics alone as a causal explanation. Semantic entailment and causal correctness still need independent measurements and engineer review. Deterministic runs keep their deterministic label in every configuration.

## Execution and retrieval

New investigations use a dedicated BullMQ AI queue at concurrency one. Live agentic and hybrid runs first request a model-selected tool plan, validate every name against a read-only allowlist, insert required log prerequisites, and execute in dependency order. The plan accepts no tool arguments, tenant IDs or write operations. Telemetry, detection and notices retain their operations queue. The operations worker supports investigation jobs already queued by earlier versions. Both workers participate in readiness, failure recording and shutdown.

Trace reads include environment and incident time boundaries. Evidence collection retains membership revalidation, cancellation, an eight-tool ceiling and a 15-second collection budget. The provider retains its timeout, context and output budgets. Exact quote checks also run in Express before report storage.

Provider context selection preserves evidence classes before filling the 28-record budget. Truncated output fails validation. Internal failure categories distinguish timeout, HTTP, configuration and output validation. Excerpts are bounded at 850 characters for inference.

Runbook candidates retain tenant and tag filters, current version checks, query bounds and opt-in vector providers. A local reranker weights title and content coverage and diversifies results by document. Fixture runbook usage and actual retrieval quality are distinct measurements.

## Evaluation

AI Investigations displays the latest 1,000 workspace runs grouped by configuration and provider. Completion, failure, abstention, excerpt verification, withheld hypotheses and average duration are operational measures. Ground-truth root cause accuracy is evaluated offline.

The development corpus retains five original scenarios. A new synthetic held-out corpus adds DNS, TLS certificate, OOM, JWT signature, rate-limit and deadlock mechanisms, plus deployment-only and injection abstention cases. It was created after the initial implementation and has not supplied prompts or model answers. These small fixtures need independent review and broader production incident coverage.

Use the existing Python evaluator with --mode live, --configuration standalone/rag/agentic/hybrid, --dataset and --output. Live requests require AI_SHARED_SECRET matching the local configured service. The evaluator retains reports and errors. Mechanism matching inspects titles and explanations and remains a lexical rubric.

## Observed evaluation results

The original live baseline was reproduced at 2/5 with 35.10 s p95. This used the original strict title rubric. Before the single-mechanism prompt refinement, the expanded title-and-explanation rubric measured standalone 1/5, RAG 2/5, agentic 3/5 and hybrid 1/5. These fixture comparisons use supplied evidence and do not measure the full worker collection or real runbook search. Agentic planning is verified separately through the worker workflow.

The new eight-case held-out corpus passed 8/8 under the automated hybrid rubric at 22.33 s p95. The deterministic analyzer passed 2/8 by abstaining on the two unsupported cases. These are synthetic lexical rubric scores. Manual inspection found overreach in the live DNS hypothesis (a temporary network cause) and the OOM hypothesis (a memory leak). The evidence establishes resolver failure and memory exhaustion but does not establish those deeper triggers. Exact excerpts and passing keyword checks cannot resolve this limitation. No answer-specific tuning followed the held-out results.

Real lexical retrieval returned the expected current document first for all four isolated technical-query cases (recall@4 and MRR both 1.0). This tiny exact-term test leaves paraphrases, noisy corpora, semantic retrieval and scale unmeasured. Run node tests/ai-evaluation/retrieval.mjs against the isolated local stack to reproduce it.
