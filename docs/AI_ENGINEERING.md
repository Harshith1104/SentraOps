# AI engineering

## Local semantic retrieval

Pull `all-minilm:22m` in Ollama, then set `LOCAL_EMBEDDING_MODEL=all-minilm:22m` for the native API and worker. Keep cloud features disabled in Ollama for local-only operation. Submit a new version of existing runbooks to build their embeddings. The worker stores vectors with the local model identifier.

With local embeddings enabled, the default `LOCAL_RETRIEVAL_MODE=semantic` prefers the cosine ranking that led the 25-query fixture. Choose `hybrid` to fuse lexical and vector ranks. Both modes retain lexical results during model outages. The API considers at most 256 scoped vector chunks and checks document version and service metadata before exposing results. The public demo uses deterministic investigation and lexical indexing. [Matched evaluation](AI_EVALUATION_RESULTS.md) · [Ollama model](https://ollama.com/library/all-minilm)

Hybrid selection prioritizes the incident service and can review up to three attributed services under one shared deadline. A single-service case can request one follow-up when a distinct eligible log remains. The first finding is supplied as comparison context and cannot be selected again from that follow-up. Reports show attributed services outside the inspected scope and retain exact source verification.

Sentra Command supports standalone, RAG, agentic and evidence-verified hybrid investigations. An asynchronous AI queue handles inference separately from telemetry and incident detection. The evaluation workspace shows tenant activity and the sanitized synthetic benchmark artifact. [Queue and retrieval implementation](AI_OPTIMIZATION_REPORT.md) · [Evaluation results](AI_EVALUATION_RESULTS.md)

FastAPI provides a model contract around Pydantic-validated inputs and outputs. A report includes the incident summary, affected components, hypotheses, supporting and contradictory records, missing information, recommended actions, limitations, risks, runbooks, and investigation status. The provider adapter requests one bounded JSON result. FastAPI and Express independently validate source IDs before storing a report.

## Provider configuration

| Mode                | Settings                                                                                                       |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| `deterministic`     | Default. No model credentials. Rule-driven interpretation of observed logs and metrics.                        |
| `openai-compatible` | Set `AI_MODEL` and `AI_API_KEY`. Set `AI_BASE_URL` to use a compatible gateway.                                |
| `gemini`            | Set `AI_MODEL` and `AI_API_KEY`. The adapter uses the Gemini OpenAI-compatible endpoint by default.            |
| `ollama`            | Set `AI_MODEL` to a locally available model, and `AI_BASE_URL` to the Ollama OpenAI-compatible base if needed. |

Use an independent `AI_SHARED_SECRET` for service-to-service authentication. The adapter sends up to 28 evidence items, up to 850 characters per evidence excerpt, and at most four short history turns. A tool plan or hybrid source selection has a 240-token budget. Other responses have 1,600 tokens in Ollama and 1,900 with hosted providers. A connection timeout, total request deadline, disabled redirects and a four-request service concurrency guard bound each call. The backend uses a slightly longer deadline. Content is passed as untrusted evidence and identities remain outside provider inputs. Provider outages produce an explicit failure, and an engineer can retry from the incident.

Ollama uses a constrained JSON response format whose citation choices are drawn from the actual request. The provider-facing grammar omits string length ranges that caused a runner crash on Ollama 0.21.2. The compact hybrid contract bounds its short lists and uses request-local opaque references. FastAPI resolves them back to supplied storage IDs and applies the full Pydantic schema. Express independently validates stored references and excerpts. [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs) · [OpenAI-compatible Ollama endpoint](https://docs.ollama.com/api/openai-compatibility)

### Enable live inference on Windows

First start the provider. Set the variables below in the PowerShell session that launches SentraOps, then restart the stack. The API and worker use the same provider mode and deadline as FastAPI.

```powershell
# Use an already installed model and a running local Ollama server.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/stop.ps1
ollama list
$env:AI_PROVIDER = 'ollama'
$env:AI_BASE_URL = 'http://127.0.0.1:11434/v1'
$env:AI_MODEL = 'qwen2.5-coder:7b'
$env:AI_TIMEOUT_SECONDS = '75'
$env:AI_SHARED_SECRET = node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start.ps1
.venv/Scripts/python.exe tests/ai-evaluation/evaluate.py --mode live --configuration hybrid --case 1 --output .runtime/hybrid-smoke.json
```

For OpenAI-compatible hosting, use `AI_PROVIDER=openai-compatible`, `AI_MODEL=<your model>`, and `AI_API_KEY=<your key>`. Leave `AI_BASE_URL` unset for the default `https://api.openai.com/v1`, or supply the provider's compatible base URL ending in its version prefix. For Gemini, use `AI_PROVIDER=gemini` and the same model and key variable names. The default base URL is `https://generativelanguage.googleapis.com/v1beta/openai`. The hosted provider deadline defaults to 22 seconds. `AI_TIMEOUT_SECONDS` accepts 5 through 120. Choose a model that supports the configured JSON response format. Cloud calls can send bounded operational excerpts to the chosen provider. Configure retention, permitted regions and data handling with that provider before enabling it in a deployment.

To return to credential-free demo mode, stop the stack and unset the model variables or set `AI_PROVIDER=deterministic` before starting again. The AI panel labels the mode returned by FastAPI.

The assistant stores threads per workspace and user and displays the latest 30 conversations. Its browser transport streams collection progress and validated answer chunks using server-sent events. The API saves a validated response and its source references before emitting it. A model’s raw completion remains internal until the citation gate checks it.

## Evaluation

The hybrid selects at most three distinct directly observed records. When logs and traces identify multiple services, it independently reviews up to two service groups, prioritizing the incident's service. Each group uses up to 12 direct records and six context items and shares the configured synthesis deadline. The merge retains the leading supported candidate from each group, surfaces scoped contradictory records and lists unresolved services. Each excerpt comes from the server's copy. The application retrieves degraded declared dependencies and traces with observed neighboring services using tenant-scoped queries and fixed result limits.

Atlas-backed retrieval fuses lexical and vector ranks over current document versions. Agent runbook searches honor document tags such as `service:checkout-api` and `environment:production` when present and retain general runbooks. Results are labelled hybrid semantic when a configured embedding model supplies vectors and hybrid hashed vector when the local hashed representation is used. A missing or unavailable Atlas index keeps lexical retrieval available. Hosted vector execution requires an authorized index and embedding endpoint. The opt-in live AI path applies an hourly workspace request budget before model-backed investigation or assistant calls. The dedicated public demo stays deterministic.

The tenant-scoped operational table groups the latest 1,000 investigations by configuration, provider and model. It shows queue wait and elapsed execution from existing timestamps and provider token totals where present. New worker runs record retries and terminal provider error categories, including timeouts. Live failures remain explicit. The current pipeline has no silent deterministic fallback and older records can lack operational fields. Synthetic evaluations remain in their own table.

The 9 December frozen run adds a fresh four-case result to the existing **AI Investigations** benchmark table. The read-only service health tool can use the bounded Impact graph to select scoped neighboring services. Evaluation fixtures and live workspace runs are recorded separately. [Latest results and reproduction](AI_EVALUATION_RESULTS.md)

```sh
python tests/ai-evaluation/evaluate.py --mode deterministic
python tests/ai-evaluation/evaluate.py --mode live --url http://127.0.0.1:8000
```

The live command uses a running configured provider and `AI_SHARED_SECRET`. Set `AI_INPUT_USD_PER_MILLION` and `AI_OUTPUT_USD_PER_MILLION` to estimate billed token cost when the provider returns usage. The authenticated `/evaluation-profile` reports mode, model, timeout and pipeline fingerprint for resumable runs. Complete sample definitions, scoring and commands are in the [evaluation results](AI_EVALUATION_RESULTS.md).

### Observed results on 1 December 2026

| Mode                                               | Composite case score | Valid structured results | p95 elapsed |
| -------------------------------------------------- | -------------------: | -----------------------: | ----------: |
| Deterministic, in process                          |                  5/5 |                      5/5 |    0.301 ms |
| Ollama 0.21.2, `qwen2.5-coder:7b`, through FastAPI |                  2/5 |                      4/5 |    27.108 s |

Ollama passed the database and heartbeat evaluation cases. The error-rate and exceptions cases returned valid cited reports but missed the required hypothesis label. The latency case returned 502, so its output was withheld. The four accepted responses reported 2,724 input tokens and 1,136 output tokens in total. The local inference used no billed provider API. Hardware and electricity costs were outside this run.

In the separate full-stack Ollama run, the compiled worker completed a real simulated database investigation through all eight tools. The stored report cited one runbook, contained valid source references, and reported 2,443 input and 812 output tokens. BullMQ recorded **119.638 seconds over two attempts**. The completing attempt took **55.679 seconds**. The incident-scoped assistant returned one cited source in **5.362 seconds**. This verifies the provider path and persistence. The labelled quality result remains below the five-case gate. The deterministic mode remains the local default.

A small labelled case set measures regression behavior. Production evaluation needs larger samples, false-positive and false-negative analysis, adversarial corpus checks, and independent reviewer agreement. [Dataset](../tests/ai-evaluation/scenarios.json)
