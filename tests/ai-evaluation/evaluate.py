import argparse
import hashlib
import json
import math
import os
import sys
import time
from pathlib import Path

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / "apps" / "ai-service"))

import httpx
from main import Evidence, Investigation, Report, deterministic, evaluation_profile, validate_report


def digest(value):
    return hashlib.sha256(value).hexdigest()


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def rescore(row, fixture, configuration):
    strict = "expectedMechanisms" in fixture
    expected = fixture.get("expectedMechanisms")
    if expected is None:
        expected = [{"phrase": fixture["expected"], "supports": fixture["supports"]}] if fixture["expected"] else []
    row = {**row, "expectsMechanism": bool(expected), "expectedMechanisms": len(expected)}
    if "report" not in row:
        return row
    report = row["report"]
    hypotheses = report["hypotheses"]
    options = [
        [index for index, hypothesis in enumerate(hypotheses)
         if expected_item["phrase"].casefold() in
         (hypothesis["title"] + " " + hypothesis["explanation"]).casefold()
         and set(expected_item["supports"]).issubset(hypothesis["supporting"])]
        for expected_item in expected
    ]
    assignments = {}

    def assign(mechanism, tried):
        for hypothesis in options[mechanism]:
            if hypothesis in tried:
                continue
            tried.add(hypothesis)
            if hypothesis not in assignments or assign(assignments[hypothesis], tried):
                assignments[hypothesis] = mechanism
                return True
        return False

    for mechanism in range(len(options)):
        assign(mechanism, set())
    row["answered"] = report["status"] == "investigated"
    row["abstained"] = report["status"] == "insufficient_evidence"
    row["matchedMechanisms"] = len(assignments)
    row["mechanismMatch"] = row["answered"] and bool(expected) and len(assignments) == len(expected)
    row["expectedEvidence"] = len(assignments) == len(expected)
    if strict:
        row["unmatchedHypotheses"] = len(hypotheses) - len(assignments)
    row["expectedRunbookIncluded"] = (
        configuration == "standalone" or not fixture.get("runbook") or fixture["runbook"] in report["runbooks"]
    )
    row["passed"] = row["validCitations"] and row["expectedRunbookIncluded"] and (
        row["mechanismMatch"] and not row.get("unmatchedHypotheses") if expected else row["abstained"]
    )
    return row


def summarize(rows):
    answered = [row for row in rows if row.get("answered")]
    positive = [row for row in rows if row["expectsMechanism"]]
    latencies = sorted(row["elapsedMs"] for row in rows)
    return {
        "attempted": len(rows),
        "passed": sum(bool(row.get("passed")) for row in rows),
        "answered": len(answered),
        "correctAnswered": sum(bool(row.get("passed")) for row in answered),
        "positiveCases": len(positive),
        "correctMechanisms": sum(bool(row.get("passed")) for row in positive),
        "expectedMechanisms": sum(row["expectedMechanisms"] for row in rows),
        "matchedMechanisms": sum(row.get("matchedMechanisms", 0) for row in rows),
        "multiFaultCases": sum(row["expectedMechanisms"] > 1 for row in rows),
        "multiFaultPassed": sum(row["expectedMechanisms"] > 1 and bool(row.get("passed")) for row in rows),
        "partialMultiFault": sum(
            row["expectedMechanisms"] > 1 and 0 < row.get("matchedMechanisms", 0) < row["expectedMechanisms"]
            for row in rows
        ),
        "unmatchedHypotheses": sum(row.get("unmatchedHypotheses", 0) for row in rows),
        "abstentionCases": len(rows) - len(positive),
        "appropriateAbstentions": sum(bool(row.get("abstained")) and not row["expectsMechanism"] for row in rows),
        "incorrectAbstentions": sum(bool(row.get("abstained")) for row in positive),
        "validCitations": sum(bool(row.get("validCitations")) for row in rows),
        "validStructured": sum("report" in row for row in rows),
        "failed": sum("error" in row for row in rows),
        "timeouts": sum(row.get("error") in ("TimeoutException", "ReadTimeout") or
                        row.get("failureCode") == "provider_timeout" for row in rows),
        "fallbacks": 0,
        "p50Ms": latencies[math.ceil(len(latencies) * .5) - 1] if latencies else None,
        "p95Ms": latencies[math.ceil(len(latencies) * .95) - 1] if latencies else None,
        "inputTokens": sum(row["inputTokens"] for row in rows if "inputTokens" in row) if any("inputTokens" in row for row in rows) else None,
        "outputTokens": sum(row["outputTokens"] for row in rows if "outputTokens" in row) if any("outputTokens" in row for row in rows) else None,
        "estimatedUsd": sum(row["estimatedUsd"] for row in rows if "estimatedUsd" in row) if any("estimatedUsd" in row for row in rows) else None,
    }


def run_case(fixture, index, profile, configuration, client):
    evidence = [Evidence(href="/logs", **item) for item in fixture["evidence"]]
    request = Investigation(
        title=fixture["title"], service=fixture["service"], kind=fixture["kind"],
        evidence=evidence, configuration=configuration,
    )
    row = {"id": str(index), "case": fixture["title"]}
    started = time.perf_counter()
    try:
        if client is None:
            filtered = evidence if configuration in ("agentic", "hybrid") else [
                item for item in evidence if item.type in
                (("incident", "log", "metric", "runbook") if configuration == "rag" else ("incident", "log", "metric"))
            ]
            if configuration == "standalone":
                filtered = filtered[:10]
            report = deterministic(request.model_copy(update={"evidence": filtered}))
        else:
            response = client.post("/investigate", json=request.model_dump())
            response.raise_for_status()
            payload = response.json()
            if payload["mode"] != profile["provider"] or payload.get("model") != profile["model"]:
                raise ValueError("Evaluation provider identity changed")
            if payload.get("configuration") != configuration:
                raise ValueError("Evaluation configuration changed")
            report = Report.model_validate(payload["report"])
            for key in ("inputTokens", "outputTokens"):
                if key in payload:
                    row[key] = payload[key]
            prices = [os.getenv(name) for name in ("AI_INPUT_USD_PER_MILLION", "AI_OUTPUT_USD_PER_MILLION")]
            if all(price is not None for price in prices) and all(key in row for key in ("inputTokens", "outputTokens")):
                row["estimatedUsd"] = (row["inputTokens"] * float(prices[0]) + row["outputTokens"] * float(prices[1])) / 1e6
        row.update(report=validate_report(report, evidence).model_dump(), validCitations=True)
    except httpx.HTTPStatusError as error:
        row.update(error=type(error).__name__, statusCode=error.response.status_code)
        try:
            detail = error.response.json().get("detail")
            if isinstance(detail, dict):
                row["failureCode"] = detail.get("code")
                row["invalidFields"] = detail.get("fields", [])
        except (ValueError, AttributeError):
            pass
    except (httpx.HTTPError, ValueError, KeyError) as error:
        row["error"] = type(error).__name__
    row["elapsedMs"] = round((time.perf_counter() - started) * 1000, 3)
    return rescore(row, fixture, configuration)


def evaluate(args, client=None):
    dataset = args.dataset or Path(__file__).with_name("scenarios.json")
    raw = dataset.read_bytes()
    fixtures = json.loads(raw)
    indices = args.case if args.case else list(range(1, len(fixtures) + 1))
    if not indices or len(set(indices)) != len(indices) or any(index < 1 or index > len(fixtures) for index in indices):
        raise ValueError("Select unique cases within the dataset")
    if client is not None:
        response = client.get("/evaluation-profile")
        response.raise_for_status()
        profile = response.json()
        if profile["provider"] == "deterministic" or not profile["model"]:
            raise ValueError("Live evaluation requires a configured live provider")
        client.timeout = httpx.Timeout(profile["timeoutSeconds"] + 15)
    else:
        profile = {**evaluation_profile(), "provider": "deterministic", "model": None}

    identity = {
        **profile, "mode": args.mode, "configuration": args.configuration,
        "dataset": dataset.name, "datasetSha256": digest(raw), "caseIndices": indices,
        "evaluatorSha256": digest(Path(__file__).read_bytes()),
    }
    progress = Path(str(args.output) + ".progress.json") if args.output else None
    result = {"identity": identity, "status": "incomplete", "cases": []}
    if progress and progress.exists():
        prior = json.loads(progress.read_text(encoding="utf-8"))
        if prior.get("identity") != identity:
            raise ValueError("Checkpoint fingerprint differs. Use a new output path.")
        result = prior
    if result["status"] == "complete" and any(str(index) not in {row["id"] for row in result["cases"]} for index in indices):
        raise ValueError("Completed checkpoint is missing cases")
    when = {row["id"]: row for row in result["cases"]}
    for index in indices:
        if str(index) in when and not (args.retry_failed and "error" in when[str(index)]):
            continue
        row = run_case(fixtures[index - 1], index, profile, args.configuration, client)
        when[str(index)] = row
        result.update(status="incomplete", cases=[when[str(key)] for key in indices if str(key) in when])
        if progress:
            write_json(progress, result)
        print(f"{args.configuration} {len(result['cases'])}/{len(indices)} {row['case']}", file=sys.stderr, flush=True)
    result.update(status="complete", metrics=summarize(result["cases"]))
    if progress:
        write_json(progress, result)
        write_json(args.output, result)
    print(json.dumps(result, indent=2))
    return 0 if result["metrics"]["passed"] == len(indices) else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=("deterministic", "live"), default="deterministic")
    parser.add_argument("--configuration", choices=("standalone", "rag", "agentic", "hybrid"), default="agentic")
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--dataset", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--case", type=int, action="append", help="Select a one-based fixture index. Repeat to select more.")
    parser.add_argument("--retry-failed", action="store_true", help="Replace failed attempt records in the matching checkpoint.")
    arguments = parser.parse_args()
    if arguments.mode == "live":
        with httpx.Client(base_url=arguments.url, headers={"x-internal-secret": os.environ["AI_SHARED_SECRET"]},
                          timeout=15, follow_redirects=False) as session:
            sys.exit(evaluate(arguments, session))
    sys.exit(evaluate(arguments))
