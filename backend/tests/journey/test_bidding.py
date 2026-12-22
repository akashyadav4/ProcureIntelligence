from datetime import date

from fastapi.testclient import TestClient

from procintel.journey import bidding, calendar

NOTICE = date(2027, 3, 1)


def entry(days, **over):
    e = {"competition": "international", "open": True, "noticeDate": NOTICE.isoformat(),
         "submissionDate": calendar.add_business_days(NOTICE, days).isoformat()}
    e.update(over)
    return e


def one(items, rule_id):
    return [f for f in items if f["rule_id"] == rule_id]


def test_29_business_days_flags_and_30_passes():
    f = one(bidding.check_bidding(entry(29)), "R-30")[0]
    assert f["result"] == "flag" and f["values"]["businessDays"] == 29 and f["values"]["minimum"] == 30
    assert one(bidding.check_bidding(entry(30)), "R-30")[0]["result"] == "pass"


def test_agreed_shorter_with_bank_passes_with_a_note():
    f = one(bidding.check_bidding(entry(20, agreedShorterWithBank=True)), "R-30")[0]
    assert f["result"] == "pass" and "agreed with the Bank" in f["message"]


def test_a_holiday_in_the_period_counts_against_the_business_days():
    holidays = [calendar.add_business_days(NOTICE, 5).isoformat()]
    f = one(bidding.check_bidding(entry(30, holidays=holidays)), "R-30")[0]
    assert f["result"] == "flag" and f["values"]["businessDays"] == 29


def test_national_competition_is_not_applicable_and_passes():
    f = one(bidding.check_bidding(entry(10, competition="national")), "R-30")[0]
    assert f["result"] == "pass" and "does not apply" in f["message"]


def test_missing_dates_are_not_checkable():
    f = one(bidding.check_bidding({"competition": "international", "noticeDate": "2027-03-01"}), "R-30")[0]
    assert f["result"] == "not_checkable" and "submission date" in f["message"]


def test_rated_criteria_with_single_envelope_flags():
    f = one(bidding.check_bidding(entry(30, ratedCriteria=True, envelopes="single")), "R-11")[0]
    assert f["result"] == "flag" and "6.29" in f["source"]["paragraph"]
    assert not one(bidding.check_bidding(entry(30, ratedCriteria=True, envelopes="two")), "R-11") or \
        one(bidding.check_bidding(entry(30, ratedCriteria=True, envelopes="two")), "R-11")[0]["result"] == "pass"


def test_method_that_differs_from_the_plan_flags_r22():
    f = one(bidding.check_bidding(entry(30, method="RFB", planMethod="RFQ")), "R-22")[0]
    assert f["result"] == "flag" and f["values"] == {"bidding": "RFB", "plan": "RFQ"}


def test_endpoint_stores_findings_and_lists_what_is_not_checked(journey_db):
    pid = "P181295/SB-HCC-458890-CS-CDS"
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    out = c.post(f"/v1/journey/packages/{pid}/bidding-checks", json=entry(29)).json()
    assert out["notChecked"] == ["What the Borrower wrote in the data sheet, the evaluation criteria, the requirements and the special conditions"]
    assert any(f["ruleId"] == "R-30" and f["result"] == "flag" for f in out["findings"])
    assert c.post(f"/v1/journey/packages/{pid}/bidding-checks", json={"noticeDate": "soon"}).status_code == 400
