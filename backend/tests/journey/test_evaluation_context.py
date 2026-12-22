"""Step 5 beside the bidding document of step 4, the Bank's award notice and the Regulations on opening and validity (5.39 to 5.41)."""
from fastapi.testclient import TestClient

from procintel.journey import evaluation

PID = "P181295/KE-ICTA-466783-GO-RFB"


def check(facts, **kw):
    return {f["rule_id"]: f for f in evaluation.check_evaluation(facts, **kw)}


def test_bids_are_opened_at_the_deadline_or_promptly_after():
    assert check({"submissionDate": "2025-02-19", "openingDate": "2025-02-19"})["R-41"]["result"] == "pass"
    late = check({"submissionDate": "2025-02-19", "openingDate": "2025-02-24"})["R-41"]
    assert late["result"] == "flag" and "5 days after" in late["message"] and "promptly" in late["message"]
    assert "before" in check({"submissionDate": "2025-02-19", "openingDate": "2025-02-18"})["R-41"]["message"]
    assert "R-41" not in check({"submissionDate": "2025-02-19"})


def test_the_second_envelope_waits_ten_business_days_after_the_technical_results():
    f = lambda **kw: check(kw)["R-42"]
    assert f(openingDate="2025-02-19", technicalResultsDate="2025-03-03", financialOpeningDate="2025-03-17")["result"] == "pass"
    early = f(openingDate="2025-02-19", technicalResultsDate="2025-03-03", financialOpeningDate="2025-03-14")
    assert early["result"] == "flag" and "9 Business Days" in early["message"]
    unknown = f(openingDate="2025-02-19", financialOpeningDate="2025-03-20")
    assert unknown["result"] == "not_checkable" and "technical results" in unknown["message"]
    sure = f(openingDate="2025-02-19", financialOpeningDate="2025-02-26")      # even results given on the opening day would be too late
    assert sure["result"] == "flag"
    assert "R-42" not in check({"openingDate": "2025-02-19"})


def test_the_award_falls_inside_the_bid_validity():
    assert check({"bidValidUntil": "2025-06-19", "awardDate": "2025-06-19"})["R-43"]["result"] == "pass"
    f = check({"bidValidUntil": "2025-06-19", "noaDate": "2025-06-10", "awardDate": "2025-06-20"})["R-43"]
    assert f["result"] == "flag" and "contract award" in f["message"]
    assert check({"bidValidUntil": "2025-06-19", "evaluationReportDate": "2025-07-01"})["R-43"]["result"] == "flag"
    assert "R-43" not in check({"bidValidUntil": "2025-06-19"})


def test_the_bid_count_against_the_award_notice():
    assert check({"bidsReceived": 4}, notice_bids=4)["R-44"]["result"] == "pass"
    f = check({"bidsReceived": 5}, notice_bids=4)["R-44"]
    assert f["result"] == "flag" and "5" in f["message"] and "4" in f["message"]
    assert "R-44" not in check({"bidsReceived": 5})


def test_the_report_against_the_bidding_document():
    doc = {"submissionDate": "2025-02-19", "method": "RFB"}
    assert check({"submissionDate": "2025-02-19", "method": "Request for Bids"}, bidding=doc)["R-45"]["result"] == "pass"
    f = check({"submissionDate": "2025-02-26", "method": "RFB"}, bidding=doc)["R-45"]
    assert f["result"] == "flag" and "2025-02-26" in f["message"] and "2025-02-19" in f["message"]
    assert "R-45" not in check({"submissionDate": "2025-02-26"}, bidding={"method": "RFB"})


def test_a_local_currency_amount_is_compared_only_in_that_currency():
    rec = {"currency": "KES", "amount": 45_300_000.0}
    assert check({"recommendedAmount": 45_300_000, "recommendedCurrency": "KES"}, record=rec)["R-36"]["result"] == "pass"
    f = check({"recommendedAmount": 40_000_000, "recommendedCurrency": "KES"}, record=rec)["R-36"]
    assert f["result"] == "flag" and "KES 40,000,000" in f["message"] and "KES 45,300,000" in f["message"]
    other = check({"recommendedAmount": 45_300_000, "recommendedCurrency": "UGX"}, record=rec)["R-36"]
    assert other["result"] == "not_checkable" and "UGX" in other["message"] and "KES" in other["message"]


def test_the_reference():
    assert check({"reference": "KE-ICTA-466783-GO-RFB"}, reference="KE-ICTA-466783-GO-RFB")["R-40"]["result"] == "pass"
    assert check({"reference": "KE-ICTA-459496-GO-RFB"}, reference="KE-ICTA-466783-GO-RFB")["R-40"]["result"] == "flag"


def test_the_endpoints(journey_db):
    from procintel.api.app import app
    c, base = TestClient(app), f"/v1/journey/packages/{PID}"
    text = b"Procurement Evaluation Report\nActivity Reference No.: KE-ICTA-466783-GO-RFB\nDate of Submission: 14 April 2025\n4. Number of bids/proposals submitted   5\nName of Bidder Alpha Office Ltd"
    got = c.post(f"{base}/evaluation-reading", files={"file": ("report.txt", text)})
    assert got.status_code == 200 and got.json()["entry"]["bidsReceived"] == 5 and got.json()["isEvaluationReport"] is True and "page" not in got.json()["words"][0] and "Alpha" not in got.text
    assert c.get(f"{base}/evaluation").status_code == 404      # reading saves nothing
    assert c.post(f"{base}/evaluation-reading", files={"file": ("x.exe", b"MZ")}).status_code == 400
    c.post(f"{base}/bidding-checks", json={"submissionDate": "2025-02-19"})
    assert c.put(f"{base}/evaluation", json={**got.json()["entry"], "submissionDate": "2025-02-26", "openingDate": "2025-02-26"}).status_code == 200
    out = {f["ruleId"]: f["result"] for f in c.post(f"{base}/evaluation-checks").json()["findings"]}
    assert out["R-45"] == "flag" and out["R-41"] == "pass" and out["R-40"] == "pass"
    assert c.put(f"{base}/evaluation", json={"recommendedCurrency": "shillings"}).status_code == 400
