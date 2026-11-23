"""One check of the checklist: the model judges it from the plan text and the history facts, and what it says is checked before it is
believed. A quote that is not in the plan is dropped; a Pass with no quote and no history fact behind it becomes Not checkable; an answer
that cannot be read becomes Not checkable with the reason. So the result never claims more than the plan shows."""
from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
from typing import Callable

from procintel.core import llm, prompts
from procintel.plancheck import text as T

RESULTS = ("Pass", "Flag", "Not checkable")
MAX_TOKENS = 2500
WORKERS = 3
MAX_QUOTES = 3
MAX_QUOTE = 240


def _message(check: dict, fields: dict, excerpt: str, facts: list[dict]) -> str:
    shown = {k: v["value"] for k, v in fields.items() if v["value"] is not None}
    wanted = [f for f in facts if check.get("history") and f["kind"] == check["history"]]
    history = "\n".join(f"{f['id']}: {f['text']}" for f in wanted) or "(none for this check)"
    return (f"CHECK: {check['name']}: {check['question']}\nWHAT TO LOOK FOR: {check['look_for']}\n\n"
            f"FACTS EXTRACTED FROM THE PLAN FOR THIS PACKAGE (JSON):\n{json.dumps(shown, ensure_ascii=False)}\n\n"
            f"HISTORY FACTS:\n{history}\n\nPLAN TEXT:\n{excerpt}")


def judge(check: dict, fields: dict, excerpt: str, plan_text: str, plan_norm: str, facts: list[dict],
          complete: Callable[..., str] = llm.complete) -> dict:
    base = {"id": check["id"], "name": check["name"], "question": check["question"]}
    try:
        raw = T.json_object(complete(prompts.get("plan_check"), _message(check, fields, excerpt, facts), temperature=0, max_tokens=MAX_TOKENS))
    except Exception as e:   # noqa: BLE001 - a check that cannot run says so; the others still run
        return base | {"result": "Not checkable", "reason": f"This check could not run: {str(e)[:160]}", "evidence": []}
    result = raw.get("result") if raw.get("result") in RESULTS else "Not checkable"
    reason = str(raw.get("reason") or "").strip()[:600] or "No reason was given."
    evidence = []
    for q in (raw.get("quotes") or [])[:MAX_QUOTES]:
        q = str(q).strip()[:MAX_QUOTE]
        if T.contains(plan_norm, q):
            evidence.append({"kind": "plan", "quote": q, "page": T.page_of(plan_text, q)})
    by_id = {f["id"]: f for f in facts}
    for fid in raw.get("facts") or []:
        if fid in by_id:
            evidence.append({"kind": "history", "fact": fid, "text": by_id[fid]["text"]})
    if raw.get("result") not in RESULTS:
        reason = f"The model's answer could not be used. {reason}"
    elif result == "Pass" and not evidence:
        result, reason = "Not checkable", "The model found it satisfied but gave no words from the plan to show it, so it is not accepted as a pass. " + reason
    return base | {"result": result, "reason": reason, "evidence": evidence}


def judge_all(checks: list[dict], fields: dict, excerpt: str, plan_text: str, plan_norm: str, facts: list[dict],
              complete: Callable[..., str] = llm.complete) -> list[dict]:
    with ThreadPoolExecutor(WORKERS) as pool:
        return list(pool.map(lambda c: judge(c, fields, excerpt, plan_text, plan_norm, facts, complete), checks))
