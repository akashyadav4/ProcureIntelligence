"""Business Days are the Borrower's working days: the weekend follows the borrower country unless the specialist chooses another."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from procintel.api.app import app
from procintel.api.routes import journey as routes
from procintel.journey import award, bidding, calendar, evaluation


@pytest.mark.parametrize("country, weekend", [
    ("Bangladesh", "fri-sat"), ("People's Republic of Bangladesh", "fri-sat"), ("Egypt, Arab Republic of", "fri-sat"), ("Iran, Islamic Republic of", "thu-fri"),
    ("Kenya", "sat-sun"), ("Romania", "sat-sun"), ("South Sudan", "sat-sun"), ("Sudan", "fri-sat"), (None, "sat-sun"),
])
def test_the_weekend_follows_the_country(country, weekend):
    assert calendar.weekend_for(country) == weekend


def test_an_award_counts_the_chosen_weekend():
    # 2026-03-05 is a Thursday: ten Business Days with Friday and Saturday off end on Thursday 2026-03-19
    t = award.compute({"notificationDate": "2026-03-05", "weekend": "fri-sat"})
    assert t["standstillEnd"] == "2026-03-19"
    assert t["businessDays"] == "Business Days: Sunday to Thursday, with no public holidays entered."
    assert award.compute({"notificationDate": "2026-03-05"})["standstillEnd"] == "2026-03-19"
    assert award.compute({"notificationDate": "2026-03-02", "weekend": "sat-sun"})["businessDays"].startswith("Business Days: Monday to Friday")


def test_bidding_and_evaluation_count_the_same_way():
    # Thursday 2026-03-05 to Sunday 2026-03-08: one Business Day with Friday and Saturday off
    found = bidding.check_bidding({"competition": "international", "noticeDate": "2026-03-05", "submissionDate": "2026-03-08", "weekend": "fri-sat"})
    assert next(f for f in found if f["rule_id"] == "R-30")["values"]["businessDays"] == 1
    found = evaluation.check_evaluation({"technicalResultsDate": "2026-03-05", "financialOpeningDate": "2026-03-08", "weekend": "fri-sat"})
    assert next(f for f in found if f["rule_id"] == "R-42")["values"]["businessDays"] == 1


@pytest.mark.parametrize("path, method, body", [
    ("award", "put", {"notificationDate": "2026-03-05"}),
    ("bidding-checks", "post", {}),
    ("evaluation", "put", {}),
])
def test_the_routes_take_the_weekend_from_the_country_and_say_so(journey_db, monkeypatch, path, method, body):
    monkeypatch.setattr(routes, "_identity", lambda package_id: ("A project", "Bangladesh"))
    client = TestClient(app)
    url = f"/v1/journey/packages/P1/W1/{path}"
    got = getattr(client, method)(url, json=body).json()
    assert "Sunday to Thursday" in got.get("timeline", got)["businessDays"]
    got = getattr(client, method)(url, json={**body, "weekend": "sat-sun"}).json()
    assert "Monday to Friday" in got.get("timeline", got)["businessDays"]
    assert getattr(client, method)(url, json={**body, "weekend": "never"}).status_code in (400, 422)
