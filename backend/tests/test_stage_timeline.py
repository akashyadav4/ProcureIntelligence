"""GET /packages/{id}/timeline and /projects/{id}/package-timelines (procintel.packages.stage_timeline): each stage has planned days from the
plan, actual days when it is over, predicted days when it is not, and a package whose contract has ended has no predictions. The plan, the
model and the data are stubbed."""
from __future__ import annotations

import json
from datetime import date
from types import SimpleNamespace

import pytest

from procintel.api.routes import packages as pkg_routes, projects as proj_routes
from procintel.packages import plan_table, stage_timeline as st
from procintel.packages.plan_source import Plan, PlanUnavailable

PID = "P1/KE-A-1-CW-RFB"
TODAY = date(2026, 11, 25)
PLAN_TEXT = "Procurement Plan\n" + "Introductory text. " * 20 + "\nKE-A-1-CW-RFB  Rehabilitation of rural roads  Works  RFB\n"
PLAN = Plan("d9", "Plan", "2026-09-22", "https://docs.example/plan.pdf", PLAN_TEXT, "txt")
EXTRACT = {"fields": {"reference": {"value": "KE-A-1-CW-RFB", "quote": "KE-A-1-CW-RFB"},
                      "noticeDate": {"value": "2026-03-01", "quote": "Introductory"},
                      "contractSignatureDate": {"value": "2026-09-01", "quote": "Introductory"},
                      "contractCompletionDate": {"value": "2027-09-01", "quote": "Introductory"}}}
STATS = SimpleNamespace(stage_stats={"all": {"bidding": {"median": 100.0, "p90": 300.0, "n": 50}, "signing": {"median": 30.0, "p90": 90.0, "n": 50},
                                              "contract": {"median": 365.0, "p90": 700.0, "n": 50}}})
BASE = {"packageId": PID, "projectId": "P1", "description": "Rehabilitation of rural roads", "procGroup": "CW", "methodCode": "RFB", "status": "active",
        "tenderStart": "2026-03-10", "awardDate": None, "contractEnd": None, "forecast": {"award": {"date": "2026-07-09"}, "contractEnd": "2027-07-09"}}


TABLE = {"ref": "KE-A-1-CW-RFB", "milestones": {
    "draft_documents": {"planned": date(2026, 1, 1), "actual": date(2026, 1, 20)}, "notice": {"planned": date(2026, 3, 1), "actual": date(2026, 3, 10)},
    "evaluation": {"planned": date(2026, 5, 1), "actual": None}, "signing": {"planned": date(2026, 9, 1), "actual": None},
    "completion": {"planned": date(2027, 9, 1), "actual": None}}}


@pytest.fixture(autouse=True)
def stubs(monkeypatch):
    st.clear()
    monkeypatch.setattr(plan_table, "package_row", lambda doc_id, url, ref: TABLE)
    monkeypatch.setattr(st.views, "package", lambda pid: dict(BASE) if pid == PID else None)
    monkeypatch.setattr(st, "_facts", lambda pid: {"signing": None, "durationDays": None})


def complete(system, user, **kw):
    return json.dumps(EXTRACT)


def run(**kw):
    return st.package_timeline(PID, STATS, plan=lambda p: PLAN, complete=complete, today=TODAY, **kw)


def rows(out):
    return {r["key"]: r for r in out["stages"]}


def test_an_active_package_has_planned_days_against_predicted_days_for_the_stages_ahead():
    out = run()
    r = rows(out)
    assert out["contractEnded"] is False and out["plan"]["docId"] == "d9"
    assert (r["preparation_to_tender"]["plannedDays"], r["preparation_to_tender"]["status"], r["preparation_to_tender"]["actualDays"]) == (59, "completed", 49)   # planned 01-01 to 03-01; actual 01-20 to 03-10
    assert r["tender_to_award"]["plannedDays"] == 61 and r["award_to_signing"]["plannedDays"] == 123                  # planned to the evaluation report, then to signing
    assert [m["key"] for m in out["milestones"]] == ["draft_documents", "notice", "evaluation", "signing", "completion"] and out["plan"]["locatedBy"] == "plan table"
    assert (r["tender_to_award"]["status"], r["tender_to_award"]["predictedDays"]) == ("in_progress", 121)          # 2026-03-10 to the forecast award 2026-07-09
    assert r["award_to_signing"]["predictedDays"] == 30                                                              # the typical signing time
    assert (r["tender_to_signing"]["plannedDays"], r["tender_to_signing"]["predictedDays"]) == (184, 151)           # plan: 03-01 to 09-01; predicted 121 + 30
    assert (r["signing_to_completion"]["plannedDays"], r["signing_to_completion"]["predictedDays"]) == (365, 365)


def test_stages_that_are_over_show_actual_days_and_no_prediction(monkeypatch):
    monkeypatch.setitem(BASE, "awardDate", "2026-06-10")
    monkeypatch.setattr(st, "_facts", lambda pid: {"signing": date(2026, 7, 10), "durationDays": 200})
    r = rows(run())
    assert (r["tender_to_award"]["status"], r["tender_to_award"]["actualDays"], r["tender_to_award"]["predictedDays"]) == ("completed", 92, None)
    assert (r["award_to_signing"]["actualDays"], r["tender_to_signing"]["actualDays"], r["tender_to_signing"]["predictedDays"]) == (30, 122, None)
    assert r["signing_to_completion"]["predictedDays"] == 200                                                          # the contract's stated duration


def test_an_ended_contract_has_no_predictions_only_planned_and_actual(monkeypatch):
    monkeypatch.setitem(BASE, "awardDate", "2026-06-10")
    monkeypatch.setitem(BASE, "contractEnd", "2026-11-01")
    monkeypatch.setattr(st, "_facts", lambda pid: {"signing": date(2026, 7, 10), "durationDays": 200})
    out = run()
    assert out["contractEnded"] is True and all(r["predictedDays"] is None for r in out["stages"])
    last = rows(out)["signing_to_completion"]
    assert (last["status"], last["plannedDays"], last["actualDays"]) == ("completed", 365, None) and "no actual completion date" in last["note"]


def test_an_actual_completion_date_in_the_plan_gives_actual_days_and_ends_the_predictions(monkeypatch):
    done = {"ref": TABLE["ref"], "milestones": {**TABLE["milestones"], "completion": {"planned": date(2027, 9, 1), "actual": date(2027, 10, 1)}}}
    monkeypatch.setattr(plan_table, "package_row", lambda doc_id, url, ref: done)
    monkeypatch.setattr(st, "_facts", lambda pid: {"signing": date(2026, 9, 10), "durationDays": None})
    out = run()
    assert out["contractEnded"] is True and rows(out)["signing_to_completion"]["actualDays"] == 386 and all(r["predictedDays"] is None for r in out["stages"])


def test_when_the_table_cannot_be_read_the_model_gives_planned_dates_only(monkeypatch):
    monkeypatch.setattr(plan_table, "package_row", lambda doc_id, url, ref: None)
    out = st.package_timeline(PID, STATS, plan=lambda p: Plan("d9", "Plan", "2026-09-22", "https://docs.example/plan.txt", PLAN_TEXT, "txt"), complete=complete, today=TODAY)
    r = rows(out)
    assert r["tender_to_signing"]["plannedDays"] == 184 and r["preparation_to_tender"]["plannedDays"] is None and "table could not be read" in out["caveats"][0]


def test_without_a_plan_or_a_model_the_planned_days_are_null_and_the_reason_is_said():
    def none(project_id):
        raise PlanUnavailable("the project has no public procurement plan")
    out = st.package_timeline(PID, STATS, plan=none, complete=complete, today=TODAY)
    assert all(r["plannedDays"] is None for r in out["stages"]) and "no public procurement plan" in out["caveats"][0] and out["plan"] is None
    out = run(planned=False)
    assert all(r["plannedDays"] is None for r in out["stages"]) and out["plan"] is None and rows(out)["tender_to_award"]["predictedDays"] == 121


def test_an_unknown_package_is_none_and_the_routes_answer_404_for_it(monkeypatch):
    assert st.package_timeline("nope", STATS, today=TODAY) is None
    monkeypatch.setattr(pkg_routes, "state", lambda: STATS)
    assert pkg_routes.get_package_timeline("nope").status_code == 404
    monkeypatch.setattr(proj_routes, "state", lambda: STATS)
    monkeypatch.setattr(proj_routes.views, "project", lambda pid: None)
    assert proj_routes.get_project_package_timelines("nope").status_code == 404


def test_the_project_route_lists_every_package(monkeypatch):
    monkeypatch.setattr(proj_routes, "state", lambda: STATS)
    monkeypatch.setattr(proj_routes.views, "project", lambda pid: {"packageList": [{"packageId": PID}, {"packageId": "gone"}]})
    out = proj_routes.get_project_package_timelines("P1", planned=False)
    assert out["count"] == 1 and out["packages"][0]["packageId"] == PID


def test_the_api_documentation_describes_the_timeline_endpoints():
    from procintel.api.app import create_app
    spec = create_app().openapi()
    assert {"/v1/packages/{package_id}/timeline", "/v1/projects/{project_id}/package-timelines"} <= set(spec["paths"])
    stage = spec["components"]["schemas"]["StageTiming"]["properties"]
    assert {"plannedDays", "actualDays", "predictedDays", "status", "note"} <= set(stage)


def test_the_plan_table_headers_become_milestones_and_a_split_date_is_read():
    ms = plan_table._milestone
    assert [ms(h) for h in ("Draft Bidding Docum ent / Justification", "Specific Procurement Notice / Invitation", "Expression of Interest Notice",
                            "Proposal Submission / Opening / Minutes", "Bid Evaluation Report and Recommendation for Award", "Combined Evaluation Report and Draft Neg otiated Contract",
                            "Signed Contract", "Contract Complet ion", "Terms of Reference", "Bidding Documents a s Issued", "Loan / Credit N o.")] == [
        "draft_documents", "notice", "notice", "opening", "evaluation", "evaluation", "signing", "completion", "draft_documents", "documents_issued", None]
    assert plan_table._date("2029-10-0\n2") == date(2029, 10, 2) and plan_table._date("") is None and plan_table._date("2026-13-40") is None
    assert plan_table._ref("CWSIP/W1- LOT 1 AND LOT 2\n/ Construction") == "CWSIP/W1-LOT1ANDLOT2" and plan_table._ref("CWSIP/W11 / Renovation of") == "CWSIP/W11"


def test_a_stale_package_gets_no_predictions(monkeypatch):
    monkeypatch.setitem(BASE, "status", "stale")
    monkeypatch.setitem(BASE, "forecast", None)
    out = run()
    assert all(r["predictedDays"] is None for r in out["stages"]) and out["contractEnded"] is False and "stale" in out["caveats"][0]


def test_every_milestone_has_planned_actual_and_predicted_days_from_the_tender_notice(monkeypatch):
    monkeypatch.setitem(BASE, "forecast", {"award": {"date": "2026-07-09"}, "contractEnd": "2027-07-09"})
    out = run()
    m = {x["key"]: x for x in out["milestones"]}
    assert (m["notice"]["plannedDays"], m["notice"]["actualDays"], m["notice"]["predictedDate"]) == (0, 0, None)           # the notice is day 0 and is done
    assert (m["draft_documents"]["plannedDays"], m["draft_documents"]["actualDays"]) == (-59, -49)                          # before the notice: negative
    assert (m["evaluation"]["plannedDays"], m["evaluation"]["predictedDate"], m["evaluation"]["predictedDays"]) == (61, "2026-07-09", 121)   # the award forecast
    assert (m["signing"]["predictedDate"], m["signing"]["predictedDays"]) == ("2026-08-08", 151)                           # + the typical 30 days to sign
    assert (m["completion"]["predictedDate"], m["completion"]["predictedDays"]) == ("2027-08-08", 516)                      # + the typical 365-day contract
    assert m["signing"]["plannedDays"] == 184


def test_milestones_that_are_done_or_a_finished_contract_have_no_predicted_days(monkeypatch):
    monkeypatch.setitem(BASE, "awardDate", "2026-06-10")
    monkeypatch.setitem(BASE, "contractEnd", "2026-11-01")
    monkeypatch.setattr(st, "_facts", lambda pid: {"signing": date(2026, 7, 10), "durationDays": 200})
    m = {x["key"]: x for x in run()["milestones"]}
    assert m["evaluation"]["actualDays"] == 92 and m["signing"]["actualDays"] == 122 and all(x["predictedDays"] is None for x in m.values())
