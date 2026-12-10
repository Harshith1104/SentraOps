import asyncio
import json
import os
from typing import TypeVar

import httpx
from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)


def provider_status():
    mode = os.getenv("AI_PROVIDER", "deterministic").strip()
    if mode not in ("deterministic", "openai-compatible", "gemini", "ollama"):
        raise RuntimeError("Unknown AI_PROVIDER")
    return mode


def provider_timeout(mode: str):
    seconds = int(os.getenv("AI_TIMEOUT_SECONDS") or (75 if mode == "ollama" else 22))
    if not 5 <= seconds <= 120:
        raise ValueError("AI_TIMEOUT_SECONDS must be between 5 and 120")
    return seconds


def bounded_input(payload: dict):
    data = dict(payload)
    if "configuration" in data:
        # Preserve every evidence class before filling the remaining context budget.
        buckets = {}
        for item in data.get("evidence", []):
            buckets.setdefault(item["type"], []).append(item)
        selected = []
        while any(buckets.values()) and len(selected) < 28:
            for bucket in buckets.values():
                if bucket and len(selected) < 28:
                    selected.append(bucket.pop(0))
        data["evidence"] = selected
    data["evidence"] = [
        {key: value[:850] if key == "content" else value for key, value in item.items()
         if key != "href" and value is not None}
        for item in data.get("evidence", [])
    ][:28]
    if "history" in data:
        data["history"] = [{**turn, "text": turn["text"][:650]} for turn in data["history"][-4:]]
    return data


def ollama_schema(value):
    # Older Ollama grammars expand length ranges before sampling. Pydantic enforces the full bounds.
    if isinstance(value, dict):
        return {
            key: ollama_schema(item) for key, item in value.items()
            if key not in {"minLength", "maxLength", "minItems", "maxItems"}
        }
    if isinstance(value, list):
        return [ollama_schema(item) for item in value]
    return value


def constrain_citations(schema, evidence):
    def exact_ids(field, sources):
        ids = sorted({item["id"] for item in sources})
        if ids:
            field["items"]["enum"] = ids
        else:
            field["maxItems"] = 0

    properties = schema["properties"]
    if "tools" in properties:
        return schema
    if "source" in properties:
        operational = [item for item in evidence if item["type"] in ("log", "trace")]
        direct = sorted({item["id"] for item in operational})
        properties["source"] = {"enum": [None, *direct]}
        exact_ids(properties["additional"], operational)
        properties["additional"].setdefault("maxItems", 2)
        exact_ids(properties["contradictory"], evidence)
        exact_ids(properties["runbooks"], [item for item in evidence if item["type"] == "runbook"])
        properties["contradictory"].setdefault("maxItems", 5)
        properties["runbooks"].setdefault("maxItems", 3)
        return schema
    if "citations" in properties:
        exact_ids(properties["citations"], evidence)
        return schema

    runbooks = [item for item in evidence if item["type"] == "runbook"]
    exact_ids(properties["runbooks"], runbooks)
    hypothesis = schema["$defs"]["Hypothesis"]["properties"]
    exact_ids(hypothesis["supporting"], evidence)
    exact_ids(hypothesis["contradictory"], evidence)
    if not any(item["type"] in ("log", "metric", "trace") for item in evidence):
        properties["status"]["enum"] = ["insufficient_evidence"]
        properties["hypotheses"]["maxItems"] = 0
    return schema


async def provider_request(
    mode: str, output: type[T], payload: dict, instructions: str
) -> tuple[T, dict[str, int], set[str]]:
    bases = {
        "openai-compatible": "https://api.openai.com/v1",
        "gemini": "https://generativelanguage.googleapis.com/v1beta/openai",
        "ollama": "http://127.0.0.1:11434/v1",
    }
    base = os.getenv("AI_BASE_URL") or bases[mode]
    api_key = os.getenv("AI_API_KEY") or ("ollama" if mode == "ollama" else "")
    model = os.getenv("AI_MODEL")
    if not model or not api_key:
        raise RuntimeError("The configured model or provider credential is missing")
    schema = output.model_json_schema()
    bounded = bounded_input(payload)
    supplied = {item["id"] for item in bounded["evidence"]}
    selection_output = "source" in schema["properties"]
    references = {}
    if selection_output:
        # Compact grammar choices leave room for the result when sources have long storage IDs.
        for index, item in enumerate(bounded["evidence"], start=1):
            reference = f"E{index}"
            references[reference] = item["id"]
            item["id"] = reference
    schema = constrain_citations(schema, bounded["evidence"])
    messages = [
        {"role": "system", "content": instructions + " Keep each field concise. Return one JSON object conforming to this schema. "
         + json.dumps(schema, ensure_ascii=False, separators=(",", ":"))},
        {"role": "user", "content": json.dumps(bounded, ensure_ascii=False)},
    ]
    response_format = (
        {"type": "json_schema", "json_schema": {
            "name": output.__name__,
            "schema": constrain_citations(ollama_schema(schema), bounded["evidence"]),
            "strict": True,
        }}
        if mode == "ollama" else {"type": "json_object"}
    )
    timeout = provider_timeout(mode)
    async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=4), follow_redirects=False) as client:
        response = await asyncio.wait_for(
            client.post(
                base.rstrip("/") + "/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": model, "messages": messages, "response_format": response_format,
                    "max_tokens": 240 if output.__name__ in ("ToolPlan", "MechanismSelection") else 1600 if mode == "ollama" else 1900, "temperature": 0,
                },
            ),
            timeout=timeout,
        )
        response.raise_for_status()
        data = response.json()
    try:
        if data["choices"][0].get("finish_reason") == "length":
            raise ValueError("Provider output exceeded its token budget")
        text = data["choices"][0]["message"]["content"]
        result = output.model_validate_json(text)
        if selection_output:
            selection = result.model_dump()
            source = selection["source"]
            result = output.model_validate({
                "source": references[source] if source is not None else None,
                "additional": [references[item] for item in selection["additional"]],
                "contradictory": [references[item] for item in selection["contradictory"]],
                "runbooks": [references[item] for item in selection["runbooks"]],
            })
        usage = data.get("usage") or {}
        counts = {
            key: int(usage[original])
            for key, original in (("inputTokens", "prompt_tokens"), ("outputTokens", "completion_tokens"))
            if isinstance(usage.get(original), int)
        }
        return result, counts, supplied
    except (KeyError, IndexError, TypeError) as error:
        raise ValueError("Provider response is incomplete") from error
