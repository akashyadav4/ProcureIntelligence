"""What walking the eight steps on a real package (P164824/SER-EDGE-RFB-G-25-56) showed, each pinned by a test that failed first."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from procintel.journey import applicability, bidding, evaluation, evidence, methods, plan_rules, ppsd

PID = "P164824/SER-EDGE-RFB-G-25-56"


def client():
    from procintel.api.app import app
    return TestClient(app)


def one(items, rule_id):
    return [f for f in items if (f.get("rule_id") or f.get("ruleId")) == rule_id][0]


@pytest.mark.parametrize("written,code", [
    ("Request for bids", "RFB"), ("RFB", "RFB"), (" rfb ", "RFB"), ("Request for Bids (RFB)", "RFB"), ("Request for quotations", "RFQ"), ("Request for proposals", "RFP"),
    ("Quality and cost-based selection", "QCBS"), ("Quality- and Cost-Based Selection", "QCBS"), ("Direct selection", "DIR"), ("CDS", "DIR"), ("Direct", "DIR"),
    ("Individual consultant selection", "INDV"), ("Something else", "SOMETHING ELSE"), ("", None), (None, None)])
def test_a_method_is_the_same_method_by_name_or_code(written, code):
    assert methods.code(written) == code


def test_r22_does_not_flag_a_method_written_two_ways(journey_db):
    ppsd.save("P164824", {"form": "short", "contracts": [{"title": "t", "category": "goods", "selectionMethod": "RFB", "sourceText": "r"}]}, "ana")
    plan_rules.confirm_link(PID, "G-1", ppsd.current("P164824")["contracts"][0]["id"], "ana")
    out = plan_rules.run_plan_checks(PID, {"id": "G-1", "title": "t", "method": "Request for bids"}, date(2026, 12, 22))
    assert one(out, "R-22")["result"] == "pass"
    assert one(bidding.check_bidding({"method": "Request for bids", "planMethod": "RFB"}), "R-22")["result"] == "pass"
    assert one(bidding.check_bidding({"method": "Request for bids", "planMethod": "RFQ"}), "R-22")["result"] == "flag"


def test_step_4_does_not_apply_to_quotations_written_in_words():
    assert applicability.for_package("post", "Request for quotations")[4]["state"] == "not_applicable"


def test_step_4_does_not_apply_to_quotations_even_before_a_review_route_is_set():
    out = applicability.for_package(None, "Request for quotations")
    assert out[4]["state"] == "not_applicable" and out[5]["reason"] == "review route not set"


def test_the_award_record_conflict_is_written_for_a_person():
    f = one(evaluation.check_evaluation({"recommendedAmountUsd": 3_500_000.0}, record={"valueUsd": 3_216_900}), "R-36")
    assert "recommended amount" in f["message"] and "US$3,500,000" in f["message"] and "US$3,216,900" in f["message"] and "recommendedAmountUsd" not in f["message"]


def test_the_pack_says_when_every_lesson_comes_from_this_project(journey_db):
    lesson = lambda project: {"text": "x", "citation": {"id": "1", "projectId": project}}
    gaps = lambda lessons: evidence.pack(PID, lambda _: [], lambda _: lessons)["gaps"]
    assert any("this project's own reports" in g for g in gaps([lesson("P164824"), lesson("P164824")]))
    assert not any("own reports" in g for g in gaps([lesson("P164824"), lesson("P999999")]))


def test_what_was_typed_in_steps_3_and_4_is_still_there_after_a_reload(journey_db):
    c, base = client(), f"/v1/journey/packages/{PID}"
    assert c.get(f"{base}/entries/3").status_code == 404
    row = {"id": "G-1", "title": "Data system", "method": "RFB", "reviewType": "post", "plannedDates": {"notice": "2025-07-20"}}
    assert c.post(f"{base}/plan-checks", json={"planRow": row}).status_code == 200
    got = c.get(f"{base}/entries/3").json()["entry"]
    assert got["title"] == "Data system" and got["plannedDates"] == {"notice": "2025-07-20"}
    assert c.post(f"{base}/bidding-checks", json={"competition": "international", "noticeDate": "2025-07-20", "holidays": ["2025-08-15"]}).status_code == 200
    assert c.get(f"{base}/entries/4").json()["entry"]["holidays"] == ["2025-08-15"]
    assert c.get(f"{base}/entries/5").status_code == 404


def test_the_rail_uses_the_saved_plan_row_when_no_review_route_is_chosen(journey_db):
    c, base = client(), f"/v1/journey/packages/{PID}"
    c.post(f"{base}/plan-checks", json={"planRow": {"id": "G-1", "reviewType": "post"}})
    out = c.get(f"{base}/state").json()
    assert out["reviewType"] == "post" and out["steps"][3]["applicability"] == "sampled"
    chosen = c.get(f"{base}/state", params={"reviewType": "prior"}).json()
    assert chosen["reviewType"] == "prior" and chosen["steps"][3]["applicability"] == "applies"


def test_every_finding_about_a_contract_names_it(journey_db):
    from procintel.journey import ppsd_rules
    ppsd.save("P164824", {"form": "short", "overallRiskRating": {"value": "high", "sourceText": "high"}, "contracts": [
        {"title": t, "category": "works", "estimatedCostUsd": 20_000_000, "competition": "international", "envelopes": "single", "sourceText": t} for t in ("Road A", "Road B")]}, "ana")
    out = ppsd_rules.run_ppsd_checks("P164824", date(2026, 12, 22))
    assert {f["ruleId"] for f in out} >= {"R-10", "R-11", "R-12"}
    assert all(f["values"].get("title") in ("Road A", "Road B") for f in out if f["subject"] != "project")
