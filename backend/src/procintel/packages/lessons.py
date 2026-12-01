"""Risks and lessons for a package already in the data: the package is assessed as if it were being planned (the same
assessment as /assess), and each risk is returned with the records it rests on, each lesson with the report passage it comes
from and what it matched this package on. Nothing here is made up: a risk with no record behind it is flagged `cited: false`.
"""
from __future__ import annotations

from typing import Callable

from procintel.api.schemas import AssessRequest
from procintel.monitoring import views
from procintel.packages import catalog


def request_for(package_id: str) -> dict | None:
    """The /assess request that describes this package, or None when there is no such package. ValueError when it lacks what an
    assessment needs (a country or a method)."""
    base = views.package(package_id)
    if base is None:
        return None
    from procintel.core import db
    con = db.connect(read_only=True)
    try:
        facts = catalog._facts(con, package_id)
    finally:
        con.close()
    if not facts["country"] or not base["methodCode"]:
        raise ValueError("the package has no country or no procurement method, so it cannot be assessed")
    return AssessRequest(countryCode=facts["country"]["code"], procGroup=base["procGroup"], methodCode=base["methodCode"],
                         sector=facts["sector"], estimatedValueUsd=facts["valueUsd"], description=base["description"],
                         projectId=base["projectId"], withPrecedents=True).model_dump()


def risks_and_lessons(package_id: str, assess: Callable[[dict], dict]) -> dict | None:
    """The answer for /packages/{id}/riskslessons; None when there is no such package."""
    body = request_for(package_id)
    if body is None:
        return None
    result = assess(body)
    risks = [{"id": r["id"], "label": r["label"], "level": r["level"], "stage": r.get("stage"), "basis": r["basis"],
              "detail": r["detail"], "sources": r.get("evidence") or [], "cited": bool(r.get("evidence"))} for r in result["risks"]]
    lessons = [{"text": p["citation"]["quote"], "citation": p["citation"], "relevance": p["relevance"],
                "why": p.get("matchedOn") or [], "stage": p.get("stage")} for p in result.get("precedents", [])]
    return {"packageId": package_id, "risks": risks, "lessons": lessons, "caveats": result["meta"]["caveats"]}
