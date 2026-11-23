"""Check a plan for one package: read it, find the package in it, extract the facts, compare with history, run the checks."""
from __future__ import annotations

from typing import Callable

from procintel.core import llm
from procintel.packages import catalog
from procintel.plancheck import config, evaluate, extract, history, locate, reader
from procintel.plancheck import text as T

MAX_PASTED = 2_000_000
ASPECT = "A review aid, not a decision: the Bank procurement specialist checks the evidence and decides what to recommend."


class NoModel(RuntimeError):
    """No language model is configured (HTTP 503)."""


def _empty_fields() -> dict:
    return {n: {"value": None, "quote": ""} for n in extract.FIELDS}


def check_plan(package_id: str, *, filename: str | None, content: bytes | None, pasted: str | None, state, only: list[str] | None = None,
               complete: Callable[..., str] = llm.complete) -> dict | None:
    """The result, None for an unknown package. ValueError for a plan that cannot be used or an unknown check id; NoModel without a model."""
    pkg = catalog.get_package(package_id, state.similar, 3)
    if pkg is None:
        return None
    selected = config.checks(only)
    if only and (unknown := sorted(set(only) - {c["id"] for c in config.checks()})):
        raise ValueError(f"unknown checks {unknown}; see GET /plan-checks")
    if not selected:
        raise ValueError("no checks are switched on")
    if complete is llm.complete and not llm.available():
        raise NoModel("no language model is configured")
    if content:
        plan_text, fmt = reader.read(filename or "plan.txt", content), reader.format_of(filename or "plan.txt")
    else:
        plan_text, fmt = (pasted or "").strip(), "text"
        if len(plan_text) < 20:
            raise ValueError("send the plan as a file, or its text in the text field")
        if len(plan_text) > MAX_PASTED:
            raise ValueError("the pasted text is too long; send a file")
    plan_norm = T.norm(plan_text)
    ex = locate.locate(plan_text, package_id, pkg["description"])
    caveats = [ASPECT, *ex.notes]
    if (problem := config.override_problem()):
        caveats.append(f"plan_checks.json was ignored: {problem}")
    info = {"filename": filename, "format": fmt, "characters": len(plan_text), "locatedBy": ex.located_by, "rowsFound": ex.rows}
    comparables = [{"packageId": c["packageId"], "reason": c["reason"], "tenderToAwardDays": c["tenderToAwardDays"]} for c in pkg["comparables"]]
    if ex.located_by is None:                                   # a long plan with no sign of this package: nothing to judge
        fields, missing, facts = _empty_fields(), list(extract.REQUIRED) + ["plannedDates"], []
        results = [{"id": c["id"], "name": c["name"], "question": c["question"], "result": "Not checkable",
                    "reason": "The plan has no line for this package, so there is nothing to judge.", "evidence": []} for c in selected]
    else:
        try:
            got = extract.extract(ex.text, plan_norm, locate.activity_ref(package_id), pkg["description"], complete)
            fields, missing = got["fields"], got["missing"]
            if got["dropped"]:
                caveats.append("Not accepted because their words were not found in the plan: " + ", ".join(got["dropped"]) + ".")
        except Exception as e:   # noqa: BLE001 - the checks can still read the text themselves
            fields, missing = _empty_fields(), list(extract.REQUIRED) + ["plannedDates"]
            caveats.append(f"The facts could not be extracted from the plan ({str(e)[:100]}); the checks read the text directly.")
        facts = history.facts(pkg["procGroup"], fields, state.bench, state.options["methods"], pkg["methodCode"])
        results = evaluate.judge_all(selected, fields, ex.text, plan_text, plan_norm, facts, complete)
    count = lambda r: sum(1 for x in results if x["result"] == r)   # noqa: E731
    return {"packageId": package_id, "plan": info, "extracted": fields, "missing": missing, "checks": results,
            "summary": {"pass": count("Pass"), "flag": count("Flag"), "notCheckable": count("Not checkable")},
            "history": [{"id": f["id"], "kind": f["kind"], "text": f["text"]} for f in facts], "comparables": comparables, "caveats": caveats}
