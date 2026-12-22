from datetime import date

import pytest
from fastapi.testclient import TestClient

from procintel.journey import award

FRI = date(2026, 12, 18)


def ids(t):
    return {f["rule_id"]: f for f in t["findings"]}


def test_standstill_is_ten_business_days_after_a_friday_notification():
    t = award.timeline(FRI)
    assert t["standstillEnd"] == date(2027, 1, 1) and t["debriefRequestDeadline"] == date(2026, 12, 23)
    assert t["debriefDue"] == date(2026, 12, 30)


def test_a_holiday_moves_the_standstill_end():
    assert award.timeline(FRI, holidays=frozenset({date(2026, 12, 25)}))["standstillEnd"] == date(2027, 1, 4)


def test_a_delayed_debrief_extends_the_standstill_to_five_business_days_after_it():
    t = award.timeline(FRI, delayed_debriefs=[date(2027, 1, 5)])
    assert t["standstillEnd"] == date(2027, 1, 12) and "5.82" in ids(t)["R-32"]["source"]["paragraph"]


def test_two_delayed_debriefs_end_five_days_after_the_last():
    assert award.timeline(FRI, delayed_debriefs=[date(2027, 1, 5), date(2027, 1, 8)])["standstillEnd"] == date(2027, 1, 15)


def test_a_debrief_requested_earlier_is_due_five_days_after_that_request():
    assert award.timeline(FRI, debrief_requested=date(2026, 12, 21))["debriefDue"] == date(2026, 12, 28)


def test_no_standstill_for_a_single_bid_cites_5_80():
    t = award.timeline(FRI, no_standstill_reason="single_bid")
    assert t["standstillEnd"] is None and "5.80" in ids(t)["R-31"]["source"]["paragraph"] and ids(t)["R-31"]["result"] == "pass"


def test_unknown_no_standstill_reason_raises():
    import pytest
    with pytest.raises(ValueError):
        award.timeline(FRI, no_standstill_reason="because")


def test_award_inside_the_standstill_flags_and_on_the_next_day_passes():
    assert ids(award.timeline(FRI, contract_award_date=date(2027, 1, 1)))["R-31"]["result"] == "flag"
    assert ids(award.timeline(FRI, contract_award_date=date(2027, 1, 4)))["R-31"]["result"] == "pass"


def test_contract_award_notice_is_due_ten_business_days_after_notifying_the_winner():
    t = award.timeline(FRI, award_notified=date(2027, 1, 4))
    assert t["contractAwardNoticeDue"] == date(2027, 1, 18)
    assert ids(award.timeline(FRI, award_notified=date(2027, 1, 4), can_published=date(2027, 1, 19)))["R-33"]["result"] == "flag"
    assert ids(award.timeline(FRI, award_notified=date(2027, 1, 4), can_published=date(2027, 1, 18)))["R-33"]["result"] == "pass"


def test_no_award_notified_gives_no_can_deadline():
    t = award.timeline(FRI)
    assert t["contractAwardNoticeDue"] is None and ids(t)["R-33"]["result"] == "not_checkable"


def test_save_and_get_store_the_record_and_findings(journey_db):
    pid = "P181295/SB-HCC-458890-CS-CDS"
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    assert c.get(f"/v1/journey/packages/{pid}/award").status_code == 404
    body = {"notificationDate": "2026-12-18", "holidays": ["2026-12-25"],
            "complaints": [{"date": "2026-12-22", "from": "Bidder A", "summary": "Evaluation criteria", "status": "open"}]}
    out = c.put(f"/v1/journey/packages/{pid}/award", json=body).json()
    assert out["timeline"]["standstillEnd"] == "2027-01-04" and out["record"]["complaints"][0]["status"] == "open"
    assert {f["ruleId"] for f in out["timeline"]["findings"]} == {"R-31", "R-32", "R-33"} and out["timeline"]["notChecked"] == ["Complaints read from STEP"]
    again = c.get(f"/v1/journey/packages/{pid}/award").json()
    assert again["timeline"]["standstillEnd"] == "2027-01-04"
    assert c.put(f"/v1/journey/packages/{pid}/award", json={"notificationDate": "soon"}).status_code == 400


def test_the_response_states_the_business_day_assumption(journey_db):
    pid = "P181295/SB-HCC-458890-CS-CDS"
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    assert "no public holidays entered" in c.put(f"/v1/journey/packages/{pid}/award", json={"notificationDate": "2026-12-18"}).json()["timeline"]["businessDays"]
    assert "1 public holiday you entered" in c.put(f"/v1/journey/packages/{pid}/award", json={"notificationDate": "2026-12-18", "holidays": ["2026-12-25"]}).json()["timeline"]["businessDays"]


@pytest.mark.parametrize("record, words", [
    ({"notificationDate": "2099-01-01"}, "Notification of Intention to Award (2099-01-01) is in the future"),
    ({"notificationDate": "2026-06-01", "awardNotifiedDate": "2026-05-01"}, "before the Notification of Intention to Award"),
    ({"notificationDate": "2026-06-01", "canPublishedDate": "2099-01-01"}, "Contract Award Notice (2099-01-01) is in the future"),
])
def test_impossible_award_dates_are_refused(journey_db, record, words):
    with pytest.raises(ValueError) as e:
        award.save("P1/A-1", record, "ana")
    assert words in str(e.value) and award.get("P1/A-1") is None
