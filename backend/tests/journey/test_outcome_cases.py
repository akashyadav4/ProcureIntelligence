"""Step 8: dates to start from, actual time against the benchmark, the labelled case and its reuse for a similar package."""
import pytest
from fastapi.testclient import TestClient

from procintel.journey import award, brief, entries, evidence, outcome, plan_rules, ppsd

from test_brief import seed

PID, OTHER = "P181295/W-1", "P222222/W-9"
BENCH = {"medianDays": 106, "p90Days": 210, "n": 146, "scope": "Goods via RFB"}
LABELS = {"procGroup": "CW", "methodCode": "RFB", "countryCode": "KE", "country": "Kenya", "description": "Rural roads", "projectId": "P181295"}


def body(notice="2025-01-01", awarded="2025-05-21", planned="2025-04-01", interventions=()):
    return {"milestones": [{"name": "Tender notice", "planned": "2025-01-01", "actual": notice}, {"name": "Contract award", "planned": planned, "actual": awarded}],
            "interventions": list(interventions)}


def test_the_actual_time_is_compared_with_the_benchmark_and_the_plan(journey_db):
    t = outcome.save(PID, body(), "ana", BENCH)["timing"]
    assert (t["actualDays"], t["plannedDays"]) == (140, 90)
    assert t["text"] == ("From tender notice to contract award took 140 days: 50 more than the 90 planned, and 34 more than the median of 106 days for 146 comparable packages "
                         "(Goods via RFB). 9 in 10 of them finished within 210 days.")


def test_a_time_beyond_nine_in_ten_an_equal_one_and_one_without_a_benchmark(journey_db):
    assert "longer than 9 in 10 of them (210 days)" in outcome.save(PID, body(awarded="2025-12-31"), "ana", BENCH)["timing"]["text"]
    same = outcome.save(PID, body(awarded="2025-04-17", planned="2025-04-17"), "ana", BENCH)["timing"]["text"]
    assert "as planned" in same and "the same as the median" in same
    assert outcome.save(PID, body(), "ana", None)["timing"]["text"] == "From tender notice to contract award took 140 days: 50 more than the 90 planned. No benchmark was available."


def test_no_comparison_without_both_dates(journey_db):
    assert outcome.save(PID, body(notice=None), "ana", BENCH)["timing"] is None


@pytest.mark.parametrize("over, words", [
    ({"notice": "2025-06-01"}, "Contract award (2025-05-21) is before Tender notice (2025-06-01)"),
    ({"awarded": "2099-01-01"}, "Contract award (2099-01-01) is in the future"),
])
def test_impossible_actual_dates_are_refused_and_nothing_is_saved(journey_db, over, words):
    with pytest.raises(ValueError) as e:
        outcome.save(PID, body(**over), "ana", BENCH)
    assert words in str(e.value) and outcome.get(PID) is None


def test_a_completion_before_the_signing_is_refused_and_a_planned_date_may_be_anywhere(journey_db):
    rows = [{"name": "Contract signing", "actual": "2025-07-24"}, {"name": "Completion", "planned": "2099-01-01", "actual": "2020-01-01"}]
    with pytest.raises(ValueError, match="Completion"):
        outcome.save(PID, {"milestones": rows, "interventions": []}, "ana")
    assert outcome.save(PID, {"milestones": [{**rows[1], "actual": "2025-08-01"}, rows[0]], "interventions": []}, "ana")["milestones"]


def test_a_missing_field_is_named(journey_db):
    with pytest.raises(ValueError) as e:
        outcome.save(PID, {"milestones": [], "interventions": [{"date": "", "what": "Chased", "result": "Done"}]}, "ana")
    assert str(e.value) == "Intervention 1: date is missing or not a date."


def test_the_case_keeps_its_contract_plan_row_and_signed_brief(journey_db):
    ppsd.save("P181295", {"form": "short", "contracts": [{"title": "Feeder roads", "category": "works", "sourceText": "row"}]}, "ana")
    cid = ppsd.current("P181295")["contracts"][0]["id"]
    plan_rules.confirm_link(PID, "W-1", cid, "ana")
    labels = outcome.labels(PID, {"procGroup": "CW", "methodCode": "RFB", "description": "Rural roads", "country": {"code": "KE", "name": "Kenya"}})
    assert labels == {**LABELS, "planRowId": "W-1", "ppsdContractId": cid, "ppsdContract": "Feeder roads", "briefVersion": None}
    outcome.save(PID, body(), "ana", BENCH, labels)
    assert outcome.get(PID)["labels"]["ppsdContract"] == "Feeder roads"
    assert outcome.labels(PID, None)["procGroup"] is None


def test_the_signed_brief_is_the_one_kept_not_a_later_draft(journey_db):
    from test_brief import PID as BRIEFED
    seed()
    d = brief.draft(BRIEFED, "ana")
    brief.sign(BRIEFED, d["version"], "ana")
    brief.draft(BRIEFED, "ana")
    assert outcome.labels(BRIEFED, None)["briefVersion"] == 1


def test_cases_like_this_package_come_closest_first_with_the_reasons(journey_db):
    for pid, over in (("P1/A", {}), ("P1/B", {"countryCode": "GH"}), ("P1/C", {"procGroup": "GO"}), ("P1/D", {"countryCode": "GH", "methodCode": "RFQ"})):
        outcome.save(pid, body(), "ana", BENCH, {**LABELS, "projectId": "P1", **over})
    outcome.save(PID, body(), "ana", BENCH, LABELS)
    got = outcome.cases(PID, LABELS, lambda ids: set(ids))
    assert [(c["packageId"], c["reasons"]) for c in got] == [("P1/A", ["same kind of purchase", "same method", "same country"]), ("P1/B", ["same kind of purchase", "same method"]),
                                                             ("P1/D", ["same kind of purchase"])]   # another kind of purchase and the package itself are left out
    assert got[0]["timing"]["actualDays"] == 140


def test_a_case_with_nothing_to_learn_or_of_a_package_the_caller_cannot_see_is_left_out(journey_db):
    outcome.save("P1/EMPTY", {"milestones": [{"name": "Contract award", "planned": "2025-01-01"}]}, "ana", None, {**LABELS, "projectId": "P1"})
    outcome.save("P1/A", body(), "ana", BENCH, {**LABELS, "projectId": "P1"})
    outcome.save("P1/OLD", body(), "ana", BENCH)                                       # saved before cases had labels
    assert [c["packageId"] for c in outcome.cases(PID, LABELS, lambda ids: set(ids))] == ["P1/A"]
    assert outcome.cases(PID, LABELS, lambda ids: set()) == []


def test_the_evidence_pack_shows_the_cases_or_says_there_are_none(journey_db):
    args = dict(comparables_fn=lambda _: [], lessons_fn=lambda _: [])
    none = evidence.pack(PID, **args, cases_fn=lambda _: [])
    assert none["cases"] == [] and any("No outcome of a similar package has been recorded in PRISM yet." == g for g in none["gaps"])
    some = evidence.pack(PID, **args, cases_fn=lambda _: [{"packageId": OTHER}])
    assert some["cases"] == [{"packageId": OTHER}] and not any("No outcome" in g for g in some["gaps"])


PACKAGE = {"tenderStart": "2025-01-05", "awardDate": "2025-05-20", "projectName": "Roads"}


def plan(_):
    return {"planRow": {"plannedDates": {"notice": "2025-01-01", "evaluationReport": "2025-03-20", "contractSigning": "2025-05-01"}},
            "actualDates": {"contractSigning": "2025-06-02"}, "plan": {"date": "2026-02-23", "url": "u"}}


def by_name(got):
    return {m["name"]: m for m in got["milestones"]}


def test_dates_to_start_from_come_with_where_each_was_read(journey_db):
    m = by_name(outcome.suggest(PID, PACKAGE, plan))
    assert m["Tender notice"] == {"name": "Tender notice", "planned": "2025-01-01", "plannedSource": "the published plan dated 2026-02-23",
                                  "actual": "2025-01-05", "actualSource": "the World Bank procurement notices"}
    assert m["Contract award"] == {"name": "Contract award", "actual": "2025-05-20", "actualSource": "the World Bank award records"}
    assert m["Contract signing"]["actual"] == "2025-06-02" and m["Contract signing"]["actualSource"] == "the published plan dated 2026-02-23"
    assert m["Evaluation report"]["planned"] == "2025-03-20" and m["Completion"] == {"name": "Completion"}


def test_what_the_specialist_confirmed_comes_before_the_records_and_a_difference_is_said(journey_db):
    entries.save(PID, 3, {"id": "W-1", "plannedDates": {"notice": "2025-01-02"}}, "ana")
    award.save(PID, {"notificationDate": "2025-05-01", "contractAwardDate": "2025-05-22", "holidays": [], "delayedDebriefs": [], "complaints": []}, "ana")
    got = outcome.suggest(PID, PACKAGE, plan)
    m = by_name(got)
    assert m["Tender notice"]["planned"] == "2025-01-02" and m["Tender notice"]["plannedSource"] == "the plan row you checked in step 3"
    assert m["Contract award"]["actual"] == "2025-05-22" and m["Contract award"]["actualSource"] == "the award you entered in step 6"
    assert got["notes"] == ["Contract award: the award you entered in step 6 says 2025-05-22; the World Bank award records say 2025-05-20."]


def test_no_published_plan_is_said_and_the_rest_still_comes(journey_db):
    def none(_):
        raise LookupError("x")
    got = outcome.suggest(PID, PACKAGE, none)
    assert by_name(got)["Contract award"]["actual"] == "2025-05-20" and any("published plan" in n for n in got["notes"])
    assert outcome.suggest(PID, None, none)["milestones"][0] == {"name": "Tender notice"}


def test_endpoints(journey_db, monkeypatch):
    from procintel.api.routes import journey as routes
    monkeypatch.setattr(routes, "_package", lambda _: {**PACKAGE, "procGroup": "CW", "methodCode": "RFB", "description": "d", "country": {"code": "KE", "name": "Kenya"}})
    monkeypatch.setattr(routes, "_visible", lambda ids: set(ids))
    monkeypatch.setattr(routes, "_comparables", lambda _: [])
    monkeypatch.setattr(routes, "_lessons", lambda _: [])
    monkeypatch.setattr(routes.plan_reading, "read", plan)
    c = TestClient(__import__("procintel.api.app", fromlist=["app"]).app)
    assert c.get(f"/v1/journey/packages/{PID}/outcome/suggestion").json()["milestones"][0]["planned"] == "2025-01-01"
    assert c.put(f"/v1/journey/packages/{PID}/outcome", json=body()).json()["labels"]["countryCode"] == "KE"
    got = c.get(f"/v1/journey/packages/{OTHER}/evidence-pack").json()
    assert [x["packageId"] for x in got["cases"]] == [PID]
    r = c.get(f"/v1/journey/packages/{OTHER}/evidence-pack/export")
    import io

    from docx import Document
    assert PID in "\n".join(p.text for p in Document(io.BytesIO(r.content)).paragraphs)


def test_actual_dates_that_are_out_of_order_are_pointed_out(journey_db):
    """Seen in real records: a contract signed before its tender notice."""
    def early(_):
        return {**plan(_), "actualDates": {"contractSigning": "2024-12-02"}}
    notes = outcome.suggest(PID, PACKAGE, early)["notes"]
    assert "The actual dates are not in order: contract signing (2024-12-02) is before contract award (2025-05-20). Check which is right." in notes
    assert not any("not in order" in n for n in outcome.suggest(PID, PACKAGE, plan)["notes"])


def test_a_notice_issued_again_does_not_move_the_tender_notice_date(journey_db):
    def published(_):
        return {"planRow": {}, "actualDates": {"notice": "2024-12-20"}, "plan": {"date": "2026-02-23"}}

    got = outcome.suggest(PID, PACKAGE, published)
    m = by_name(got)["Tender notice"]
    assert m["actual"] == "2024-12-20" and m["actualSource"] == "the published plan dated 2026-02-23"
    assert got["notes"] == ["Tender notice: the published plan dated 2026-02-23 says 2024-12-20; the World Bank procurement notices say 2025-01-05. "
                            "The earlier date is used, as a later notice may be the same one issued again."]
