from datetime import date

import pytest
from fastapi.testclient import TestClient

from procintel.journey import plan_rules, ppsd

M = 1_000_000
PID = "P181295/SB-HCC-458890-CS-CDS"


def seed(**contract_over):
    c = {"title": "Supply of laptops", "category": "goods", "estimatedCostUsd": 3 * M, "riskRating": "moderate", "bankOversight": "prior",
         "competition": "international", "selectionMethod": "RFB", "justification": "Open market is deep", "sourceText": "Supply of laptops 3,000,000 Prior RFB"}
    c.update(contract_over)
    ppsd.save("P181295", {"form": "short", "documentDate": "2026-09-01", "contracts": [c]}, "ana")
    return ppsd.current("P181295")["contracts"][0]["id"]


def row(**over):
    r = {"id": "G-01", "title": "Supply of laptops", "method": "RFB", "reviewType": "prior", "competition": "international", "estimatedCostUsd": 3 * M,
         "plannedDates": {}, "periodFrom": "2027-01-01", "periodTo": "2028-09-30", "planDate": "2026-10-01", "sourceText": "G-01 laptops RFB prior"}
    r.update(over)
    return r


def run(r=None, **kw):
    return plan_rules.run_plan_checks(PID, r or row(), date(2026, 12, 21), **kw)


def one(items, rule_id):
    return [f for f in items if f["ruleId"] == rule_id]


def test_unlinked_plan_row_is_not_checkable_for_r21_to_r25_and_says_why(journey_db):
    seed()
    out = run()
    assert one(out, "R-20")[0]["result"] == "flag"
    for rid in ("R-21", "R-22", "R-23", "R-24", "R-25"):
        f = one(out, rid)[0]
        assert f["result"] == "not_checkable" and "not linked" in f["message"], rid


def test_all_consistent_when_linked(journey_db):
    cid = seed()
    plan_rules.confirm_link(PID, "G-01", cid, "ana")
    out = run()
    assert [f["result"] for f in out if f["ruleId"] in ("R-20", "R-21", "R-22", "R-23", "R-24", "R-25")] == ["pass"] * 6


def test_r22_flags_method_mismatch_with_both_values_and_source_words(journey_db):
    plan_rules.confirm_link(PID, "G-01", seed(), "ana")
    f = one(run(row(method="RFQ")), "R-22")[0]
    assert f["result"] == "flag" and f["values"]["plan"] == "RFQ" and f["values"]["ppsd"] == "RFB"
    assert f["values"]["ppsdSource"] == "Supply of laptops 3,000,000 Prior RFB" and f["values"]["planSource"] == "G-01 laptops RFB prior"


def test_r21_flags_a_method_with_no_justification(journey_db):
    plan_rules.confirm_link(PID, "G-01", seed(justification=None), "ana")
    assert one(run(), "R-21")[0]["result"] == "flag"


def test_r23_flags_post_review_on_contract_above_prior_review_threshold(journey_db):
    plan_rules.confirm_link(PID, "G-01", seed(bankOversight=None), "ana")      # goods, moderate risk: prior review from US$4M, so US$3M is below it
    assert one(run(row(reviewType="post")), "R-23")[0]["result"] == "pass"
    plan_rules.confirm_link(PID, "G-01", seed(bankOversight=None, estimatedCostUsd=5 * M), "ana")
    assert one(run(row(reviewType="post", estimatedCostUsd=5 * M)), "R-23")[0]["result"] == "flag"


def test_r23_flags_a_different_review_type_from_the_ppsd(journey_db):
    plan_rules.confirm_link(PID, "G-01", seed(), "ana")
    assert one(run(row(reviewType="post")), "R-23")[0]["result"] == "flag"


def test_r25_9_percent_passes_11_percent_flags(journey_db):
    plan_rules.confirm_link(PID, "G-01", seed(), "ana")
    assert one(run(row(estimatedCostUsd=3.27 * M)), "R-25")[0]["result"] == "pass"
    assert one(run(row(estimatedCostUsd=3.33 * M)), "R-25")[0]["result"] == "flag"


def test_r26_needs_18_months_and_a_plan_under_12_months_old(journey_db):
    ok = one(run(row(periodFrom="2027-01-01", periodTo="2028-06-30", planDate="2026-10-01")), "R-26")[0]
    assert ok["result"] == "pass"
    short = one(run(row(periodTo="2028-02-28")), "R-26")[0]
    assert short["result"] == "flag" and "18" in short["message"]
    old = one(run(row(planDate="2025-10-01")), "R-26")[0]
    assert old["result"] == "flag"
    assert one(run(row(periodFrom=None, periodTo=None, planDate=None)), "R-26")[0]["result"] == "not_checkable"


def test_date_logic_flags_award_before_evaluation(journey_db):
    d = {"notice": "2027-03-01", "bidOpening": "2027-04-15", "evaluationReport": "2027-06-30", "award": "2027-06-01"}
    f = one(run(row(plannedDates=d)), "R-28")[0]
    assert f["result"] == "flag" and "evaluation report" in f["message"] and "award" in f["message"]
    ok = {"notice": "2027-03-01", "bidOpening": "2027-04-15", "evaluationReport": "2027-06-01", "award": "2027-06-30"}
    assert one(run(row(plannedDates=ok)), "R-28")[0]["result"] == "pass"


STAGES = [{"key": "bidding", "label": "Advertise, bids and evaluation", "median": 120.0, "p90": 300.0, "n": 40, "scope": "all packages"},
          {"key": "signing", "label": "Award to contract signing", "median": None, "p90": None, "n": 0, "scope": None}]


def test_benchmark_flags_a_plan_faster_than_the_median_and_shows_n(journey_db):
    d = {"notice": "2027-03-01", "award": "2027-05-01"}           # 61 days
    f = one(run(row(plannedDates=d), stage_rows=STAGES), "R-29")[0]
    assert f["result"] == "flag" and f["values"]["medianDays"] == 120 and f["values"]["p90Days"] == 300 and f["values"]["n"] == 40
    d = {"notice": "2027-03-01", "award": "2027-08-01"}           # 153 days
    assert one(run(row(plannedDates=d), stage_rows=STAGES), "R-29")[0]["result"] == "pass"


def test_benchmark_warns_under_10_comparables(journey_db):
    thin = [{"key": "bidding", "label": "x", "median": None, "p90": None, "n": 0, "scope": None}]
    f = one(run(row(plannedDates={"notice": "2027-03-01", "award": "2027-05-01"}), stage_rows=thin), "R-29")[0]
    assert f["result"] == "not_checkable" and "fewer than 10" in f["message"].lower()


def test_propose_links_does_not_confirm_and_matches_on_title_and_cost(journey_db):
    cid = seed()
    contracts = ppsd.current("P181295")["contracts"]
    props = plan_rules.propose_links([{"id": "G-01", "title": "Laptops supply", "estimatedCostUsd": 3.1 * M}, {"id": "W-9", "title": "Road works", "estimatedCostUsd": 50 * M}],
                                     contracts)
    assert props == [{"planRowId": "G-01", "ppsdContractId": cid, "score": props[0]["score"]}] and props[0]["score"] >= 0.3
    assert plan_rules.get_links(PID) == {}


def test_confirm_none_clears_a_link(journey_db):
    cid = seed()
    plan_rules.confirm_link(PID, "G-01", cid, "ana")
    assert plan_rules.get_links(PID)["G-01"]["ppsdContractId"] == cid
    plan_rules.confirm_link(PID, "G-01", None, "ana")
    assert plan_rules.get_links(PID) == {}


def test_package_id_with_slash_round_trips_through_the_routes(journey_db):
    cid = seed()
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    assert c.put(f"/v1/journey/packages/{PID}/plan-links", json={"planRowId": "G-01", "ppsdContractId": cid}).status_code == 200
    got = c.get(f"/v1/journey/packages/{PID}/plan-links").json()
    assert got["links"]["G-01"]["ppsdContractId"] == cid and got["unlinkedPpsdContracts"] == []
    out = c.post(f"/v1/journey/packages/{PID}/plan-checks", json={"planRow": row()})
    assert out.status_code == 200 and {f["ruleId"] for f in out.json()["findings"]} >= {"R-20", "R-26", "R-28"}
    assert c.post(f"/v1/journey/packages/{PID}/plan-checks", json={"planRow": {"title": "no id"}}).status_code == 400


def test_an_award_planned_before_the_notice_gives_no_timing_and_names_the_dates_in_words(journey_db):
    """Seen on screen: "-347 days from notice to award", and the code name `evaluationReport`."""
    d = {"notice": "2027-03-01", "evaluationReport": "2027-05-01", "award": "2027-01-01"}
    out = run(row(plannedDates=d), stage_rows=STAGES)
    logic, bench = one(out, "R-28")[0], one(out, "R-29")[0]
    assert logic["message"] == "Planned award (2027-01-01) is before planned evaluation report (2027-05-01)."
    assert bench["result"] == "not_checkable" and "-" not in bench["message"].split("2027")[0] and "before the planned notice" in bench["message"]
