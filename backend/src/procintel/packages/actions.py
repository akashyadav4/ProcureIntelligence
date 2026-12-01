"""What to do about one package before its procurement plan is finalized (GET /packages/{id}/actions).

1. The package's row is found in the project's latest public procurement plan (procintel.packages.plan_source) and its fields are copied out
   with the words they came from (procintel.plancheck.extract: a value whose words are not in the plan is dropped). Fields that apply and are
   blank are `missing_fields`; fields the plan row cannot be read for are `unavailable_fields`.
2. The lessons from past reports that match the package (procintel.packages.lessons, the same as /risks-and-lessons) are each judged against the
   plan row by the model: applies, does not apply or insufficient evidence. An "applies" with no words found in the plan becomes
   insufficient evidence, so nothing is claimed without the plan's own words.
3. Each finding that applies carries an action. Every finding points at the sources it rests on, the plan passage and the past report passage.
"""
from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor
from typing import Callable

from procintel.api.routes.assess import assessment
from procintel.core import llm, prompts
from procintel.packages import catalog, lessons
from procintel.packages.plan_source import Plan, PlanUnavailable, latest_plan
from procintel.plancheck import extract, locate
from procintel.plancheck import text as T

MAX_LESSONS = 5
WORKERS = 3
MAX_TOKENS = 4000
MAX_QUOTES = 3
MAX_QUOTE = 240
MAX_EVIDENCE = 400
RESULTS = ("applies", "does_not_apply", "insufficient_evidence")
# core field -> the name the plan extraction uses
CORE = (("activity_reference", "reference"), ("description", "description"), ("category", "category"), ("procurement_method", "method"),
        ("review_type", "reviewType"), ("estimated_amount", "estimatedAmount"), ("planned_notice_or_invitation_date", "noticeDate"),
        ("planned_signing_date", "contractSignatureDate"))
NO_NOTICE = re.compile(r"direct|single|sole", re.I)       # methods with no public notice or invitation


class NoModel(RuntimeError):
    """No language model is configured (HTTP 503)."""


def _trim(s: str, n: int = MAX_EVIDENCE) -> str:
    s = re.sub(r"\s+", " ", s or "").strip()
    return s if len(s) <= n else s[:n - 1].rstrip() + "…"


def _applicable(field: str, fields: dict) -> bool:
    if field == "planned_notice_or_invitation_date":
        return not NO_NOTICE.search(str(fields["method"]["value"] or ""))
    return True


def _message(pkg: dict, fields: dict, excerpt: str, lesson: dict) -> str:
    c = lesson["citation"]
    shown = {k: v["value"] for k, v in fields.items() if v["value"] is not None}
    facts = {"description": pkg.get("description"), "procurementGroup": pkg.get("procGroup"), "methodCode": pkg.get("methodCode"),
             "valueUsd": pkg.get("valueUsd"), "country": (pkg.get("country") or {}).get("name"), "status": pkg.get("status"), "phase": pkg.get("phase")}
    return (f"PASSAGE FROM A PAST REPORT ({c.get('docType')}, {c.get('projectName')}, {c.get('countryCode')}; it matched this package on: "
            f"{', '.join(lesson['why']) or 'similar procurement'}):\n{lesson['text']}\n\nFACTS ABOUT THIS PACKAGE (JSON):\n{json.dumps(facts, ensure_ascii=False)}\n\n"
            f"WHAT THE CURRENT PLAN SAYS ABOUT THIS PACKAGE (JSON, copied from the plan):\n{json.dumps(shown, ensure_ascii=False)}\n\nPLAN TEXT:\n{excerpt}")


def _judge(pkg: dict, fields: dict, excerpt: str, plan_norm: str, plan_text: str, lesson: dict, complete: Callable[..., str]) -> dict:
    base = {"lesson": lesson, "quotes": []}
    try:
        raw = T.json_object(complete(prompts.get("package_actions"), _message(pkg, fields, excerpt, lesson), temperature=0, max_tokens=MAX_TOKENS))
    except Exception as e:   # noqa: BLE001 - one lesson that cannot be judged must not sink the rest
        return base | {"result": "insufficient_evidence", "risk": None, "similarity": None, "action": None,
                       "reason": f"This lesson could not be checked against the plan: {str(e)[:120]}"}
    result = raw.get("result") if raw.get("result") in RESULTS else "insufficient_evidence"
    quotes = []
    for q in (raw.get("plan_quotes") or [])[:MAX_QUOTES]:
        q = str(q).strip()[:MAX_QUOTE]
        if T.contains(plan_norm, q):
            quotes.append({"text": q, "page": T.page_of(plan_text, q)})
    reason = _trim(str(raw.get("reason") or "No reason was given."), 600)
    action = raw.get("action") if isinstance(raw.get("action"), dict) else None
    if result == "applies" and not quotes:
        result, reason = "insufficient_evidence", "The model found the condition but gave no words from the plan to show it, so it is not accepted. " + reason
    if result != "applies" or not action or not str(action.get("instruction") or "").strip():
        action = None
    return base | {"result": result, "risk": _trim(str(raw.get("risk") or ""), 300) or None, "similarity": _trim(str(raw.get("similarity") or ""), 300) or None,
                   "reason": reason, "quotes": quotes, "action": {"title": _trim(str(action.get("title") or "Act on this lesson"), 120), "instruction": _trim(str(action["instruction"]), 600)} if action else None}


def package_actions(package_id: str, state, *, plan: Callable[[str], Plan] = latest_plan, complete: Callable[..., str] = llm.complete,
                    assess: Callable[[dict], dict] = assessment) -> dict | None:
    """The answer, or None for an unknown package. PlanUnavailable (HTTP 422) when there is no readable public plan or no row for the package;
    NoModel (HTTP 503) without a language model."""
    pkg = catalog.get_package(package_id, state.similar, 3)
    if pkg is None:
        return None
    if complete is llm.complete and not llm.available():
        raise NoModel("no language model is configured")
    found = plan(pkg["projectId"])
    ex = locate.locate(found.text, package_id, pkg["description"])
    if ex.located_by is None:
        raise PlanUnavailable(f"the latest public procurement plan ({found.date or 'undated'}) has no row for this package: {'; '.join(ex.notes)}")
    plan_norm = T.norm(found.text)
    try:
        got = extract.extract(ex.text, plan_norm, locate.activity_ref(package_id), pkg["description"], complete)
        fields, unreadable = got["fields"], None
    except Exception as e:   # noqa: BLE001
        fields, unreadable = {n: {"value": None, "quote": ""} for n in extract.FIELDS}, f"the model's reading of the plan row could not be used ({str(e)[:100]})"
    missing, unavailable = [], []
    for name, key in CORE:
        if not _applicable(name, fields):
            continue
        if unreadable:
            unavailable.append({"field": name, "reason": unreadable, "source_ids": ["plan"]})
        elif fields[key]["value"] is None:
            missing.append({"field": name, "reason": "The plan row for this package shows no value for it.", "source_ids": ["plan"]})
    sources = [{"id": "plan", "url": found.url, "location": f"Procurement plan of {found.date or 'unknown date'}, row for {package_id.split('/', 1)[-1]} (found by {ex.located_by})",
                "evidence": _trim("; ".join(f"{k}: {v['quote']}" for k, v in fields.items() if v["value"] is not None and v["quote"])) or "The row was found; none of the core fields could be read from it."}]
    try:
        past = lessons.risks_and_lessons(package_id, assess)["lessons"][:MAX_LESSONS]
    except ValueError:       # no country or method: nothing to match lessons on; the field check above still stands
        past = []
    with ThreadPoolExecutor(WORKERS) as pool:
        judged = list(pool.map(lambda l: _judge(pkg, fields, ex.text, plan_norm, found.text, l, complete), past)) if not unreadable else []
    findings, actions = [], []
    for i, j in enumerate(judged, 1):
        c = j["lesson"]["citation"]
        past_id = f"past-{i}"
        sources.append({"id": past_id, "url": c.get("url"), "location": f"{c.get('title')}, {c.get('section')}", "evidence": _trim(j["lesson"]["text"])})
        plan_ids = ["plan"]
        for n, q in enumerate(j["quotes"], 1):
            sid = f"plan-{i}-{n}"
            sources.append({"id": sid, "url": f"{found.url}#page={q['page']}" if q["page"] else found.url,
                            "location": f"Procurement plan of {found.date or 'unknown date'}" + (f", page {q['page']}" if q["page"] else ""), "evidence": q["text"]})
            plan_ids.append(sid)
        fid = f"F{i}"
        findings.append({"id": fid, "risk": j["risk"] or "A risk described in a past report.", "lesson": _trim(j["lesson"]["text"]),
                         "similarity": j["similarity"] or f"Report on {c.get('projectName')} ({c.get('countryCode')}); matched on {', '.join(j['lesson']['why']) or 'similar procurement'}.",
                         "applicability": j["result"], "reason": j["reason"], "past_source_ids": [past_id], "package_source_ids": plan_ids})
        if j["action"]:
            actions.append({"finding_id": fid, **j["action"]})
    return {"package_id": package_id, "project_id": pkg["projectId"], "missing_fields": missing, "unavailable_fields": unavailable,
            "findings": findings, "actions": actions, "sources": sources}
