"""The predicted timeline of a package being planned (procintel.timeline, POST /timeline-predictions): durations from the assessment, and
with a planned tender date the milestones that follow from them."""
from __future__ import annotations

from datetime import date

import pytest

from procintel.api.routes import ROUTERS, timeline as routes
from procintel.timeline import predict
from procintel.timeline.schemas import TimelineRequest

# the shape /assess answered for a civil-works package by request for bids (Kenya, US$5m), shortened
ASSESSED = {
    "timeline": {"metric": "tender_to_award_days", "scope": "Civil Works via RFB", "n": 217, "median": 112.0, "p25": 67.0, "p75": 232.0, "p90": 342.0},
    "prediction": {"basis": "model", "days_p50": 101, "days_p90": 342, "p90_basis": "historical", "p_long": 0.23},
    "stages": [{"key": "plan", "label": "Plan and prepare documents", "median": None, "p90": None, "n": 0, "scope": None},
               {"key": "bidding", "label": "Advertise, bids and evaluation", "median": 112.0, "p90": 342.0, "n": 217, "scope": "Civil Works via RFB"},
               {"key": "signing", "label": "Award to contract signing", "median": 6.5, "p90": 49.0, "n": 364, "scope": "Civil Works via RFB"},
               {"key": "contract", "label": "Contract to completion", "median": 270.0, "p90": 605.0, "n": 699, "scope": "Civil Works via RFB"}],
    "meta": {"caveats": ["Timeline and risk numbers are statistics over historical World Bank procurement."]},
}


def test_durations_come_from_the_model_and_the_comparable_packages():
    out = predict.predict(ASSESSED, None)
    assert out["award"] == {"typicalDays": 101, "slowDays": 342, "chanceOver180Days": 0.23, "basis": "model", "slowBasis": "historical"}
    assert out["comparable"] == {"scope": "Civil Works via RFB", "n": 217, "median": 112.0, "p25": 67.0, "p75": 232.0, "p90": 342.0}
    assert [s["key"] for s in out["stages"]] == ["plan", "bidding", "signing", "contract"] and out["stages"][0]["typicalDays"] is None
    assert out["milestones"] == [] and any("no dates" in c for c in out["caveats"])            # without a start there are no dates, and it says so
    assert ASSESSED["meta"]["caveats"][0] in out["caveats"]


def test_a_planned_start_gives_the_milestones_typical_and_slow():
    out = predict.predict(ASSESSED, date(2027, 3, 1))
    m = {x["name"]: x for x in out["milestones"]}
    assert m["Tender notice"]["typicalDate"] == date(2027, 3, 1)
    assert m["Award"] == {"name": "Award", "typicalDate": date(2027, 6, 10), "slowDate": date(2028, 2, 6)}                 # +101 and +342 days
    assert m["Contract signed"]["typicalDate"] == date(2027, 6, 17) and m["Contract signed"]["slowDate"] == date(2028, 2, 13)  # +6.5 days, rounded
    assert m["Contract end"]["typicalDate"] == date(2028, 3, 13)                                                          # signed + 270
    assert m["Contract end"]["slowDate"] == date(2028, 11, 9)                      # the slow case lengthens only the award: later stages stay typical
    assert [x["name"] for x in out["milestones"]] == ["Tender notice", "Award", "Contract signed", "Contract end"]


def test_without_a_model_forecast_the_history_is_used_and_says_so():
    out = predict.predict({**ASSESSED, "prediction": None}, date(2027, 3, 1))
    assert out["award"] == {"typicalDays": 112, "slowDays": 342, "chanceOver180Days": None, "basis": "historical", "slowBasis": "historical"}
    assert {x["name"]: x["typicalDate"] for x in out["milestones"]}["Award"] == date(2027, 6, 21)


def test_no_comparable_packages_is_said_plainly_not_invented():
    out = predict.predict({"timeline": None, "prediction": None, "stages": [], "meta": {"caveats": []}}, date(2027, 3, 1))
    assert out["award"] is None and out["comparable"] is None and out["milestones"] == []
    assert any("No comparable past packages" in c for c in out["caveats"])


def test_missing_later_stages_leave_those_milestones_out():
    stages = [s for s in ASSESSED["stages"] if s["key"] != "contract"]
    names = [x["name"] for x in predict.predict({**ASSESSED, "stages": stages}, date(2027, 3, 1))["milestones"]]
    assert names == ["Tender notice", "Award", "Contract signed"]                  # no contract duration, so no contract end: nothing is invented


def test_half_a_day_rounds_up_not_to_the_even_day():
    assert predict._round(6.5) == 7 and predict._round(7.5) == 8 and predict._round(0.4) == 0


def test_the_route_assesses_without_the_lessons_and_returns_the_prediction(monkeypatch):
    seen = {}
    monkeypatch.setattr(routes, "assessment", lambda body: seen.update(body) or ASSESSED)
    out = routes.post_timeline_prediction(TimelineRequest(countryCode="KE", procGroup="CW", methodCode="RFB", estimatedValueUsd=5e6,
                                                          plannedTenderStart=date(2027, 3, 1)))
    assert seen["withPrecedents"] is False and (seen["countryCode"], seen["procGroup"], seen["methodCode"], seen["estimatedValueUsd"]) == ("KE", "CW", "RFB", 5e6)
    assert out["award"]["typicalDays"] == 101 and out["plannedTenderStart"] == date(2027, 3, 1)
    assert (routes.router, "planner") in ROUTERS


def test_the_request_is_validated():
    with pytest.raises(ValueError):
        TimelineRequest(countryCode="K", procGroup="CW", methodCode="RFB")                    # a country code has two letters
    with pytest.raises(ValueError):
        TimelineRequest(countryCode="KE", procGroup="XX", methodCode="RFB")                   # not a procurement group
    assert TimelineRequest(countryCode="KE", procGroup="GO", methodCode="RFQ").plannedTenderStart is None
