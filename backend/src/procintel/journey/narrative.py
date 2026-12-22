"""Step 7, the brief's narrative: a few sentences that say what the brief rests on, each with the record it comes from.

All of it is stated from the records as they are: what PRISM counted (the package, the checks, the comparable packages), every finding that needs attention, what
past reports say and how similar packages recorded in PRISM turned out. No language model writes any of it: asked to sum the findings up, a small model dropped
the most serious ones, left sentences hanging and blurred figures ("9 checks" became "9 steps").
"""
from __future__ import annotations

import re
from statistics import median

from procintel.answering import answer
from procintel.journey import brief, evidence
from procintel.prediction.stats import PROC_GROUP_LABELS

MAX_LESSONS = MAX_CASES = 3


def _fact(text: str, source: dict) -> dict:
    return {"text": text, "source": source}


def _package(package_id: str, p: dict) -> dict:
    what = PROC_GROUP_LABELS.get(p.get("procGroup"), "")
    kind = ", ".join(x for x in (what.lower(), f"by {p['methodCode']}" if p.get("methodCode") else "") if x)
    text = f"This brief covers package {package_id}: {(p.get('description') or 'no description').strip().rstrip('.')}" + (f" ({kind})" if kind else "")
    return _fact(text + (f", under the {p['projectName']}" if p.get("projectName") else "") + ".", {"recordId": f"package:{package_id}", "label": f"World Bank procurement notices, package {package_id}"})


def _comparables(package_id: str, found: list[dict]) -> dict:
    days = sorted(c["tenderToAwardDays"] for c in found if c.get("tenderToAwardDays") is not None)
    text = (f"{len(days)} of {len(found)} comparable packages have a timed tender-to-award period: a median of {median(days):.0f} days, from {days[0]:.0f} to {days[-1]:.0f}." if days
            else f"{len(found)} comparable packages were found; none has a timed tender-to-award period.")
    return _fact(text, {"recordId": f"comparables:{package_id}", "label": "World Bank award records, comparable packages"})


def _lesson(lesson: dict) -> dict | None:
    cite = lesson.get("citation") or {}
    quote = " ".join(answer._candidates(re.sub(r"\s+", " ", lesson.get("text") or ""))[:2])
    if not quote or not cite.get("section"):
        return None
    where = f"{cite.get('projectName') or 'project'} ({cite['projectId']})" if cite.get("projectId") else cite.get("docType") or ""
    return _fact(f"A past report says: “{quote}”", {"document": re.sub(r"\s+(?=,|$)", "", cite.get("title") or "") or f"Report {cite.get('docId')}", "edition": where, "paragraph": cite["section"],
                                                    **({"url": cite["url"]} if cite.get("url") else {})})


def _case(case: dict) -> dict:
    done = " ".join(f"What was done: {i['what'].rstrip('.')}. What came of it: {i['result'].rstrip('.')}." for i in case.get("interventions", [])[:2])
    text = f"A similar package is recorded in PRISM: {case['packageId']} ({'; '.join(x for x in (case.get('description'), ', '.join(case.get('reasons', []))) if x)}). "
    return _fact((text + ((case.get("timing") or {}).get("text") or "") + " " + done).strip(), {"recordId": f"outcome:{case['packageId']}", "label": f"Outcome recorded in PRISM, {case['packageId']}"})


def facts(package_id: str, package: dict | None, comparables: list[dict] | None, lessons: list[dict] | None, cases: list[dict] | None) -> list[dict]:
    out = [_package(package_id, package)] if package else []
    out += [_fact(c["text"], c["source"]) for c in brief.check_counts(package_id)]
    # every one of them, the latest step first: what is closest to the award is the most pressing, and the rules carry no other ranking
    flagged = sorted((line for line in brief._lines(package_id) if line["result"] == "flag"), key=lambda line: -line["step"])
    out += [_fact(line["text"], line["source"]) for line in flagged]
    if comparables:
        out.append(_comparables(package_id, comparables))
    out += [f for f in map(_lesson, (evidence.useful(lessons) or [])) if f][:MAX_LESSONS]
    return out + [_case(c) for c in (cases or [])[:MAX_CASES]]


def write(items: list[dict]) -> dict:
    """{"sentences": [{"text", "sources"}], "note": how it was made}."""
    return {"sentences": [{"text": f["text"], "sources": [f["source"]]} for f in items],
            "note": "Put together word for word from the records it names; no language model wrote any of it."}
