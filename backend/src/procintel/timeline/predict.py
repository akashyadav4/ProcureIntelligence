"""A timeline for a package being planned, from the assessment of it.

Durations are the model's forecast of tender to award (else the median of comparable past packages) and the stage benchmarks. With a
planned tender date the milestones follow: award = start + days; contract signed = award + the typical award-to-signing time; contract
end = signed + the typical contract duration. The slow case lengthens only the tender-to-award stage (to the 90th percentile); the later
stages stay typical, because adding every stage's 90th percentile would describe a case almost nobody sees.
"""
from __future__ import annotations

from datetime import date, timedelta


def _round(v: float) -> int:
    """Half a day rounds up (Python's round() sends 6.5 to 6: the nearest even number, a surprise in dates)."""
    return int(v + 0.5)


def _days(v) -> int | None:
    return None if v is None else _round(v)


def _plus(start: date | None, days: float | None) -> date | None:
    return start + timedelta(days=_round(days)) if start is not None and days is not None else None


def predict(assessed: dict, start: date | None) -> dict:
    """The TimelinePrediction for an assessment (the answer of procintel.api.routes.assess.assessment)."""
    t, p = assessed.get("timeline"), assessed.get("prediction")
    caveats = list(assessed.get("meta", {}).get("caveats", []))
    award = comparable = None
    if t:
        comparable = {"scope": t["scope"], "n": t["n"], "median": t["median"], "p25": t["p25"], "p75": t["p75"], "p90": t["p90"]}
    if p:
        award = {"typicalDays": _days(p["days_p50"]), "slowDays": _days(p["days_p90"]), "chanceOver180Days": p.get("p_long"),
                 "basis": p["basis"] if p["basis"] in ("model", "historical") else "historical", "slowBasis": p.get("p90_basis")}
    elif t:
        award = {"typicalDays": _days(t["median"]), "slowDays": _days(t["p90"]), "chanceOver180Days": None,
                 "basis": "historical", "slowBasis": "historical"}
    else:
        caveats.append("No comparable past packages: there is nothing to predict a timeline from. Try a broader procurement method or group.")
    stages = [{"key": s["key"], "label": s["label"], "typicalDays": s["median"], "slowDays": s["p90"], "n": s["n"], "scope": s["scope"]}
              for s in assessed.get("stages", [])]
    by_key = {s["key"]: s for s in stages}
    milestones: list[dict] = []
    if start is not None and award and award["typicalDays"] is not None:
        sign, run = by_key.get("signing", {}).get("typicalDays"), by_key.get("contract", {}).get("typicalDays")
        typ_award, slow_award = _plus(start, award["typicalDays"]), _plus(start, award["slowDays"])
        typ_sign, slow_sign = _plus(typ_award, sign), _plus(slow_award, sign)
        milestones = [
            {"name": "Tender notice", "typicalDate": start, "slowDate": start},
            {"name": "Award", "typicalDate": typ_award, "slowDate": slow_award},
            {"name": "Contract signed", "typicalDate": typ_sign, "slowDate": slow_sign},
            {"name": "Contract end", "typicalDate": _plus(typ_sign, run), "slowDate": _plus(slow_sign, run)},
        ]
        milestones = [m for m in milestones if m["typicalDate"] is not None]
    elif start is None:
        caveats.append("No plannedTenderStart was given, so there are durations but no dates.")
    return {"plannedTenderStart": start, "award": award, "comparable": comparable, "stages": stages, "milestones": milestones, "caveats": caveats}
