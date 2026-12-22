"""Findings of the whole-branch review (2026-12-21), each pinned by a test that failed first."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from procintel.journey import award, bidding, brief, findings, plan_rules, ppsd, ppsd_rules, rulepack, store

M = 1_000_000
PID = "P181295/SB-HCC-458890-CS-CDS"


def client():
    return TestClient(__import__("procintel.api.app", fromlist=["app"]).app)


def save_ppsd(contracts, rating="substantial"):
    ppsd.save("P181295", {"form": "long", "documentDate": "2026-09-01", "overallRiskRating": {"value": rating, "sourceText": f"rated {rating}"},
                          "contracts": contracts}, "ana")


def contract(title="c", cost=60 * M, **over):
    return {"title": title, "category": "works", "estimatedCostUsd": cost, "competition": "international", "sourceText": f"row {title}", **over}


def accept_all(scope, sid):
    for f in findings.for_scope(scope, sid):
        if f["result"] != "pass":
            findings.decide(f["id"], "accept", "", "ana")


# ---- a signed brief never changes (Critical 2) ----

def test_a_draft_update_cannot_touch_a_signed_version(journey_db):
    save_ppsd([contract()])
    ppsd_rules.run_ppsd_checks("P181295", date(2026, 12, 21))
    accept_all("project", "P181295")
    d = brief.draft(PID, "ana")
    signed = brief.sign(PID, d["version"], "ana")
    con = store.connect()
    try:
        assert brief._update_draft(con, PID, d["version"], '{"lines": ["rewritten"]}', "mallory") is False
    finally:
        con.close()
    assert brief.get(PID, d["version"])["lines"] == signed["lines"] and brief.get(PID, d["version"])["contentHash"] == signed["contentHash"]


def test_the_lock_is_conditional_so_a_second_signature_cannot_replace_the_first(journey_db):
    save_ppsd([contract()])
    ppsd_rules.run_ppsd_checks("P181295", date(2026, 12, 21))
    accept_all("project", "P181295")
    d = brief.draft(PID, "ana")
    first = brief.sign(PID, d["version"], "ana", "Ana Lopez")
    con = store.connect()
    try:
        assert brief._lock(con, PID, d["version"], "mallory", "Mallory", "deadbeef") is False
    finally:
        con.close()
    again = brief.get(PID, d["version"])
    assert again["signedBy"] == "Ana Lopez" and again["contentHash"] == first["contentHash"]


# ---- findings made on an older PPSD, or never made, cannot be signed (Important 3) ----

def test_findings_from_an_older_ppsd_version_block_signing(journey_db):
    save_ppsd([contract()], rating="high")
    ppsd_rules.run_ppsd_checks("P181295", date(2026, 12, 21))
    accept_all("project", "P181295")
    save_ppsd([contract(cost=1000)], rating="low")
    d = brief.draft(PID, "ana")
    assert any("version 1" in b and "version 2" in b for b in d["blockers"])
    with pytest.raises(brief.Blocked):
        brief.sign(PID, d["version"], "ana")


def test_a_brief_whose_ppsd_checks_were_never_run_cannot_be_signed(journey_db):
    save_ppsd([contract()])
    d = brief.draft(PID, "ana")
    assert any("not been run" in b for b in d["blockers"])


# ---- one contract's findings do not block another package's brief (Important 12) ----

def test_findings_of_a_contract_this_package_does_not_carry_out_neither_appear_nor_block(journey_db):
    save_ppsd([contract("mine"), contract("other")])
    run = ppsd_rules.run_ppsd_checks("P181295", date(2026, 12, 21))
    ids = {c["title"]: c["id"] for c in ppsd.current("P181295")["contracts"]}
    plan_rules.confirm_link(PID, "G-1", ids["mine"], "ana")
    for f in run:
        if f["subject"] != ids["other"] and f["result"] != "pass":
            findings.decide(f["id"], "accept", "", "ana")
    d = brief.draft(PID, "ana")
    assert d["blockers"] == []
    assert not any(f["subject"] == ids["other"] for f in findings.for_scope("project", "P181295") if f["decision"]) and all("other" not in l["text"] for l in d["lines"])


# ---- the signature carries the specialist's name (Important 4) ----

def test_signing_needs_the_specialists_name_and_the_label_uses_it(journey_db):
    save_ppsd([contract()])
    ppsd_rules.run_ppsd_checks("P181295", date(2026, 12, 21))
    accept_all("project", "P181295")
    c = client()
    v = c.post(f"/v1/journey/packages/{PID}/brief").json()["version"]
    assert c.post(f"/v1/journey/packages/{PID}/brief/sign", json={"version": v}).status_code == 400
    assert c.post(f"/v1/journey/packages/{PID}/brief/sign", json={"version": v, "name": "  "}).status_code == 400
    ok = c.post(f"/v1/journey/packages/{PID}/brief/sign", json={"version": v, "name": "Ana Lopez"}).json()
    assert ok["signedBy"] == "Ana Lopez" and ok["signedAccount"] and ok["signatureLabel"].startswith("Signed by Ana Lopez on ")


# ---- unchecked inputs are not_checkable (Important 5, 6) ----

def test_r30_without_a_competition_type_is_not_checkable():
    f = [x for x in bidding.check_bidding({"noticeDate": "2027-03-01", "submissionDate": "2027-03-15"}) if x["rule_id"] == "R-30"][0]
    assert f["result"] == "not_checkable" and "competition" in f["message"]


def test_r23_is_not_checkable_when_neither_the_ppsd_nor_the_threshold_can_confirm(journey_db):
    ppsd.save("P181295", {"form": "short", "contracts": [{"title": "t", "category": "goods", "competition": "international", "selectionMethod": "RFB", "sourceText": "r"}]}, "ana")
    cid = ppsd.current("P181295")["contracts"][0]["id"]
    plan_rules.confirm_link(PID, "G-1", cid, "ana")
    row = {"id": "G-1", "title": "t", "method": "RFB", "reviewType": "post", "competition": "international"}
    f = [x for x in plan_rules.run_plan_checks(PID, row, date(2026, 12, 21)) if x["ruleId"] == "R-23"][0]
    assert f["result"] == "not_checkable"


# ---- award timing (Important 7, 8) ----

def test_a_late_debrief_request_does_not_extend_the_standstill_and_gets_15_days_from_the_notice():
    t = award.timeline(date(2027, 1, 4), debrief_requested=date(2027, 1, 11), delayed_debriefs=[date(2027, 1, 20)], can_published=date(2027, 1, 25))
    assert t["standstillEnd"] == date(2027, 1, 18) and t["lateDebriefDue"] == date(2027, 2, 15)
    assert "5.84" in [f for f in t["findings"] if f["rule_id"] == "R-32"][0]["source"]["paragraph"]


def test_a_debrief_given_within_five_business_days_of_a_timely_request_is_not_delayed():
    assert award.timeline(date(2027, 1, 4), debrief_requested=date(2027, 1, 5), delayed_debriefs=[date(2027, 1, 12)])["standstillEnd"] == date(2027, 1, 18)
    assert award.timeline(date(2027, 1, 4), debrief_requested=date(2027, 1, 5), delayed_debriefs=[date(2027, 1, 13)])["standstillEnd"] == date(2027, 1, 20)


def test_a_delayed_debrief_with_no_request_date_still_extends_and_says_it_assumed_a_timely_request():
    t = award.timeline(date(2027, 1, 4), delayed_debriefs=[date(2027, 1, 20)])
    assert t["standstillEnd"] == date(2027, 1, 27) and "assum" in [f for f in t["findings"] if f["rule_id"] == "R-32"][0]["message"].lower()


def test_an_open_complaint_flags_r31_even_when_the_award_date_is_after_the_standstill():
    t = award.timeline(date(2026, 12, 18), contract_award_date=date(2027, 1, 12), open_complaints=1)
    f = [x for x in t["findings"] if x["rule_id"] == "R-31"][0]
    assert f["result"] == "flag" and "5.91" in f["message"] and "5.92" in f["message"]


def test_saving_the_award_record_counts_open_complaints(journey_db):
    body = {"notificationDate": "2026-12-18", "contractAwardDate": "2027-01-12",
            "complaints": [{"date": "2026-12-22", "from": "Bidder A", "summary": "criteria", "status": "open"}]}
    out = client().put(f"/v1/journey/packages/{PID}/award", json=body).json()
    assert [f["result"] for f in out["timeline"]["findings"] if f["ruleId"] == "R-31"] == ["flag"]


# ---- prior review at any value is stated, not hidden (Important 9) ----

def test_prior_review_below_threshold_says_other_cases_may_still_apply_and_step_2_lists_them():
    from procintel.journey import thresholds
    out = thresholds.prior_review("works", 3 * M, "low")
    assert out["result"] == "pass" and "3.3" in out["message"]
    assert any("3.3" in x and "negotiation" in x.lower() for x in rulepack.get().not_checked(2))
    assert "3.3(d)" in thresholds.prior_review("un_agency", 100_000, "low")["message"]


# ---- the low-value tick does not skip the routes (Important 10) ----

def test_a_low_value_low_risk_contract_with_a_large_cost_is_still_routed(journey_db):
    save_ppsd([contract(cost=80 * M, lowValueLowRisk=True), contract("no cost", cost=None, lowValueLowRisk=True)], rating="high")
    out = ppsd_rules.run_ppsd_checks("P181295", date(2026, 12, 21))
    r03 = [f for f in out if f["ruleId"] == "R-03"]
    assert [f["result"] for f in r03] == ["flag"]


# ---- bad input is a 400, never a 500 (Important 11) ----

def test_impossible_dates_and_junk_lists_are_400s(journey_db):
    c = client()
    base = f"/v1/journey/packages/{PID}"
    assert c.post(f"{base}/bidding-checks", json={"competition": "international", "noticeDate": "2026-13-01"}).status_code == 400
    assert c.post(f"{base}/bidding-checks", json={"competition": "international", "holidays": ["junk"]}).status_code == 400
    assert c.put(f"{base}/evaluation", json={"awardDate": "2026-02-30"}).status_code == 400
    assert c.put(f"{base}/award", json={"notificationDate": "2026-02-30"}).status_code == 400
    assert c.put(f"{base}/award", json={"notificationDate": "2026-12-18", "holidays": ["xx"]}).status_code == 400
    assert c.put(f"{base}/outcome", json={"milestones": [{"name": "x", "planned": "2026-13-45"}]}).status_code == 400
    assert c.put("/v1/journey/projects/P181295/ppsd", json={"form": "short", "documentDate": "2026-02-30"}).status_code == 400


def test_a_malformed_plan_row_is_a_400(journey_db):
    c = client()
    url = f"/v1/journey/packages/{PID}/plan-checks"
    assert c.post(url, json={"planRow": {"id": ["a"]}}).status_code == 400
    assert c.post(url, json={"planRow": {"id": "G-1", "estimatedCostUsd": "lots"}}).status_code == 400
    assert c.post(url, json={"planRow": {"id": "G-1", "plannedDates": {"notice": "2026-13-45"}}}).status_code == 400
    assert c.post(url, json={"planRow": {"id": "G-1", "title": "ok"}}).status_code == 200
