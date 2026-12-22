import pytest
from fastapi.testclient import TestClient

from procintel.journey import ppsd


def body(**over):
    b = {"form": "short", "documentDate": "2026-06-01",
         "overallRiskRating": {"value": "substantial", "sourceText": "The overall procurement risk rating has been assessed as substantial"},
         "earlyMarketEngagement": {"value": "planned", "sourceText": "Early Market Engagement will be undertaken"},
         "contracts": [{"title": "eProcurement system", "category": "non_consulting", "estimatedCostUsd": 700000, "competition": "open",
                        "selectionMethod": "RFB", "sourceText": "eProcurement system & data and spend analysis $700,000 Post Open RFB"}]}
    b.update(over)
    return b


def test_save_twice_makes_version_2_and_keeps_version_1(journey_db):
    assert ppsd.save("P181237", body(), "ana")["version"] == 1
    assert ppsd.save("P181237", body(form="long"), "ana")["version"] == 2
    assert [h["version"] for h in ppsd.history("P181237")] == [2, 1]
    assert ppsd.current("P181237")["form"] == "long"
    assert [h["form"] for h in ppsd.history("P181237")] == ["long", "short"]


def test_value_without_source_text_is_rejected(journey_db):
    bad = body(overallRiskRating={"value": "substantial", "sourceText": ""})
    with pytest.raises(ValueError):
        ppsd.save("P181237", bad, "ana")
    assert ppsd.current("P181237") is None


def test_contract_without_source_text_is_rejected(journey_db):
    bad = body(contracts=[{"title": "x", "category": "works", "sourceText": ""}])
    with pytest.raises(ValueError):
        ppsd.save("P181237", bad, "ana")


def test_enum_values_outside_the_spec_are_rejected(journey_db):
    with pytest.raises(ValueError):
        ppsd.save("P181237", body(overallRiskRating={"value": "severe", "sourceText": "x"}), "ana")


def test_current_returns_latest_with_contract_ids(journey_db):
    ppsd.save("P181237", body(), "ana")
    cur = ppsd.current("P181237")
    assert cur["contracts"][0]["id"] == "P181237:1:1" and cur["createdBy"] == "ana" and cur["projectId"] == "P181237"


def test_endpoints_put_get_history_and_404(journey_db):
    from procintel.api.app import app
    c = TestClient(app)
    assert c.get("/v1/journey/projects/P999999/ppsd").status_code == 404
    assert c.put("/v1/journey/projects/P181237/ppsd", json=body()).json()["version"] == 1
    assert c.get("/v1/journey/projects/P181237/ppsd").json()["contracts"][0]["title"] == "eProcurement system"
    assert len(c.get("/v1/journey/projects/P181237/ppsd/history").json()["versions"]) == 1
    bad = c.put("/v1/journey/projects/P181237/ppsd", json=body(overallRiskRating={"value": "severe", "sourceText": "x"}))
    assert bad.status_code == 400
