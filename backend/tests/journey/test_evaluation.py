import json

from fastapi.testclient import TestClient

from procintel.journey import evaluation

PID = "P181295/SB-HCC-458890-CS-CDS"
FACTS = {"bidsReceived": 3, "evaluationReportDate": "2027-06-01", "noaDate": "2027-06-15", "awardDate": "2027-07-01", "recommendedAmountUsd": 1_000_000}


def one(items, rule_id):
    return [f for f in items if f["rule_id"] == rule_id]


def test_dates_in_order_pass_and_noa_before_report_flags():
    assert one(evaluation.check_evaluation(FACTS), "R-34")[0]["result"] == "pass"
    f = one(evaluation.check_evaluation({**FACTS, "noaDate": "2027-05-20"}), "R-34")[0]
    assert f["result"] == "flag" and "notification of intention to award" in f["message"].lower()


def test_award_before_noa_flags_and_fewer_than_two_dates_is_not_checkable():
    assert one(evaluation.check_evaluation({**FACTS, "awardDate": "2027-06-10"}), "R-34")[0]["result"] == "flag"
    assert one(evaluation.check_evaluation({"bidsReceived": 3}), "R-34")[0]["result"] == "not_checkable"


def test_bid_count_is_context_only_when_comparables_are_given():
    f = one(evaluation.check_evaluation(FACTS, comparable_bid_counts=[3, 4, 5, 6, 3, 4, 5, 8, 4, 5]), "R-35")[0]
    assert f["result"] == "pass" and f["message"].startswith("Context") and f["values"]["comparableMedian"] == 4.5 and f["values"]["n"] == 10


def test_bid_count_without_comparable_data_says_so_and_is_not_checkable():
    f = one(evaluation.check_evaluation(FACTS), "R-35")[0]
    assert f["result"] == "not_checkable" and f["message"].startswith("Context") and "no bid counts" in f["message"]


def test_amount_conflict_with_the_award_record_is_returned_side_by_side():
    out = evaluation.check_evaluation(FACTS, record={"awardDate": "2027-07-01", "valueUsd": 1_200_000})
    f = one(out, "R-36")[0]
    assert f["result"] == "flag" and f["values"]["conflict"] == {"field": "recommendedAmountUsd", "entered": 1_000_000, "record": 1_200_000,
                                                                "source": "World Bank contract award records"}
    assert one(evaluation.check_evaluation(FACTS, record={"valueUsd": 1_005_000}), "R-36")[0]["result"] == "pass"     # inside 1%


def test_no_award_record_amount_is_not_checkable():
    assert one(evaluation.check_evaluation(FACTS, record=None), "R-36")[0]["result"] == "not_checkable"
    assert one(evaluation.check_evaluation(FACTS, record={"valueUsd": None}), "R-36")[0]["result"] == "not_checkable"


def test_award_date_conflict_with_the_record_is_also_shown():
    f = one(evaluation.check_evaluation(FACTS, record={"awardDate": "2027-07-09", "valueUsd": 1_000_000}), "R-36")[0]
    assert f["result"] == "flag" and f["values"]["conflict"]["field"] == "awardDate"


def keys(obj):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield k
            yield from keys(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from keys(v)


def test_response_never_ranks_bidders(journey_db):
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    assert c.post(f"/v1/journey/packages/{PID}/evaluation-checks").status_code == 404
    assert c.put(f"/v1/journey/packages/{PID}/evaluation", json=FACTS).status_code == 200
    out = c.post(f"/v1/journey/packages/{PID}/evaluation-checks").json()
    assert not [k for k in keys(out) if "rank" in k.lower() or "score" in k.lower()]
    assert "never ranks bidders" in json.dumps(out) and out["notChecked"]
    assert c.get(f"/v1/journey/packages/{PID}/evaluation").json()["bidsReceived"] == 3
    assert c.put(f"/v1/journey/packages/{PID}/evaluation", json={"bidsReceived": -1}).status_code == 400
