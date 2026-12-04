import argparse
import json
import math
import os
import sys
import time
from pathlib import Path

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / "apps" / "ai-service"))

import httpx
from main import Evidence, Investigation, Report, deterministic, validate_report
from openai_compat import provider_timeout


def evaluate(mode, url, configuration="agentic", dataset=None, output=None):
    fixtures = json.loads((Path(dataset) if dataset else Path(__file__).parent / "scenarios.json").read_text(encoding="utf-8"))
    live_timeout = provider_timeout("ollama") + 15 if mode == "live" else None
    measurements = []
    for fixture in fixtures:
        request = Investigation(
            title=fixture["title"], service=fixture["service"], kind=fixture["kind"],
            evidence=[Evidence(href="/logs", **item) for item in fixture["evidence"]], configuration=configuration,
        )
        started = time.perf_counter()
        try:
            if mode == "deterministic":
                report = deterministic(request)
                usage = {}
            else:
                response = httpx.post(
                    url.rstrip("/") + "/investigate",
                    json=request.model_dump(),
                    headers={"x-internal-secret": os.environ["AI_SHARED_SECRET"]},
                    timeout=live_timeout,
                )
                response.raise_for_status()
                payload = response.json()
                if payload["mode"] == "deterministic":
                    raise ValueError("Live evaluation requires a configured model provider")
                report = Report.model_validate(payload["report"])
                usage = {key: payload[key] for key in ("inputTokens", "outputTokens") if key in payload}
            report = validate_report(report, request.evidence)
            ground_truth = fixture["expected"]
            matches = [item for item in report.hypotheses if ground_truth and ground_truth in (item.title + " " + item.explanation).casefold()]
            correct = bool(matches) if ground_truth else report.status == "insufficient_evidence"
            sources_ok = not fixture["supports"] or any(set(fixture["supports"]).issubset(item.supporting) for item in matches)
            runbook_ok = configuration == "standalone" or not fixture["runbook"] or fixture["runbook"] in report.runbooks
            costs = {
                key: float(os.environ[price]) * usage[key] / 1_000_000
                for key, price in (("inputTokens", "AI_INPUT_USD_PER_MILLION"), ("outputTokens", "AI_OUTPUT_USD_PER_MILLION"))
                if key in usage and price in os.environ
            }
            measurements.append({
                "case": fixture["title"], "hypothesisMatch": correct, "expectedEvidence": sources_ok,
                "expectedRunbookIncluded": runbook_ok, "validCitations": True, "report": report.model_dump(), **usage,
                **({"estimatedUsd": sum(costs.values())} if len(costs) == 2 else {}),
            })
        except httpx.HTTPStatusError as error:
            measurements.append({
                "case": fixture["title"], "error": type(error).__name__, "statusCode": error.response.status_code, "detail": error.response.text[:500],
            })
        except (httpx.HTTPError, ValueError, KeyError) as error:
            measurements.append({"case": fixture["title"], "error": type(error).__name__, "detail": str(error)[:500]})
        measurements[-1]["elapsedMs"] = round((time.perf_counter() - started) * 1000, 3)
        if output:
            Path(output + ".progress.json").write_text(
                json.dumps({"mode": mode, "configuration": configuration, "dataset": str(dataset or "scenarios.json"),
                            "completed": len(measurements), "total": len(fixtures), "cases": measurements}, indent=2),
                encoding="utf-8",
            )
    success = sum(all(item.get(key) for key in ("hypothesisMatch", "expectedEvidence", "expectedRunbookIncluded", "validCitations")) for item in measurements)
    ordered = sorted(item["elapsedMs"] for item in measurements)
    result = {"mode": mode, "configuration": configuration, "dataset": str(dataset or "scenarios.json"), "passed": success, "total": len(measurements), "p95Ms": ordered[math.ceil(len(ordered) * .95)-1], "cases": measurements}
    encoded = json.dumps(result, indent=2)
    if output:
        Path(output).write_text(encoded, encoding="utf-8")
    print(encoded)
    return 0 if success == len(measurements) else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=("deterministic", "live"), default="deterministic")
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--configuration", choices=("standalone", "rag", "agentic", "hybrid"), default="agentic")
    parser.add_argument("--dataset")
    parser.add_argument("--output")
    arguments = parser.parse_args()
    sys.exit(evaluate(arguments.mode, arguments.url, arguments.configuration, arguments.dataset, arguments.output))
