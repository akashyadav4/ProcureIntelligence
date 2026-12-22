import pytest
from fastapi.testclient import TestClient

from procintel.journey import outcome

PID = "P181295/SB-HCC-458890-CS-CDS"
BODY = {"milestones": [{"name": "Contract signing", "planned": "2027-08-01", "actual": "2027-08-04"},
                       {"name": "Award", "planned": "2027-07-10", "actual": "2027-07-08"},
                       {"name": "Completion", "planned": "2028-12-01"}],
        "interventions": [{"date": "2027-05-02", "what": "Extended the bidding period by two weeks", "result": "Four bids received instead of two"}]}


def test_variance_days_is_actual_minus_planned(journey_db):
    got = outcome.save(PID, BODY, "ana")
    assert [m["varianceDays"] for m in got["milestones"]] == [3, -2, None]


def test_actual_missing_gives_no_variance(journey_db):
    assert outcome.save(PID, {"milestones": [{"name": "x", "planned": "2027-01-01"}]}, "ana")["milestones"][0]["varianceDays"] is None


def test_intervention_requires_what_and_result(journey_db):
    with pytest.raises(ValueError):
        outcome.save(PID, {"interventions": [{"date": "2027-05-02", "what": "", "result": "x"}]}, "ana")
    with pytest.raises(ValueError):
        outcome.save(PID, {"interventions": [{"date": "2027-05-02", "what": "x", "result": ""}]}, "ana")


def test_outcome_is_stored_with_the_benchmark_at_save_time(journey_db):
    outcome.save(PID, BODY, "ana", benchmark={"medianDays": 120, "n": 40, "scope": "all packages"})
    got = outcome.get(PID)
    assert got["benchmark"] == {"medianDays": 120, "n": 40, "scope": "all packages"} and got["savedBy"] == "ana"
    outcome.save(PID, BODY, "ana", benchmark={"medianDays": 99, "n": 12, "scope": "x"})
    assert outcome.get(PID)["benchmark"]["medianDays"] == 99      # a new save keeps the benchmark current at that time


def test_get_returns_none_before_anything_is_saved(journey_db):
    assert outcome.get(PID) is None


def test_rating_outside_useful_not_useful_is_400_and_a_valid_one_is_stored(journey_db):
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    assert c.post("/v1/journey/feedback", json={"targetKind": "finding", "targetId": "abc", "rating": "great"}).status_code == 400
    assert c.post("/v1/journey/feedback", json={"targetKind": "plan", "targetId": "abc", "rating": "useful"}).status_code == 400
    ok = c.post("/v1/journey/feedback", json={"targetKind": "finding", "targetId": "abc", "rating": "not_useful", "comment": "wrong threshold"})
    assert ok.status_code == 200 and ok.json()["rating"] == "not_useful"
    assert [r["rating"] for r in outcome.ratings("finding", "abc")] == ["not_useful"]


def test_endpoints_put_get_and_validation(journey_db):
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    assert c.get(f"/v1/journey/packages/{PID}/outcome").status_code == 404
    assert c.put(f"/v1/journey/packages/{PID}/outcome", json=BODY).json()["milestones"][0]["varianceDays"] == 3
    assert c.get(f"/v1/journey/packages/{PID}/outcome").json()["interventions"][0]["result"].startswith("Four bids")
    assert c.put(f"/v1/journey/packages/{PID}/outcome", json={"milestones": [{"name": "x", "planned": "tomorrow"}]}).status_code == 400
