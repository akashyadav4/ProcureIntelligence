"""GET /packages/{id}/actions (procintel.packages.actions): the package row is found in the latest public plan, its blank fields are
listed, each lesson from a past report is judged against the plan, and nothing is claimed without words found in the plan. The plan and
the model are stubbed; what matters is what the code does with what a model might say."""
from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from procintel.api.routes import packages as routes
from procintel.packages import actions, catalog, lessons, plan_source
from procintel.packages.plan_source import Plan, PlanUnavailable

PID = "P1/KE-A-1-CW-RFB"
PLAN_TEXT = ("Procurement Plan\nPeriod covered: entire project\n" + "Introductory text about the plan. " * 10 + "\n"
             "KE-A-1-CW-RFB   Rehabilitation of rural roads   Works   Request for Bids   Prior   5,000,000\nContract signature 2027-09-15\n")
PLAN = Plan("d9", "Procurement Plan", "2026-09-22", "https://docs.example/plan.pdf", PLAN_TEXT, "txt")
PKG = {"packageId": PID, "projectId": "P1", "description": "Rehabilitation of rural roads", "procGroup": "CW", "methodCode": "RFB",
       "valueUsd": 5_000_000, "country": {"code": "KE", "name": "Kenya", "region": "x"}, "status": "active", "phase": "bidding"}
LESSON = {"text": "Contracts signed late left the works unfinished at closing.", "relevance": 0.9, "why": ["same country"], "stage": None,
          "citation": {"id": "c1", "docId": "d1", "docType": "ICR", "title": "Completion report", "section": "Lessons", "quote": "q",
                       "url": "https://docs.example/icr.pdf", "projectId": "P0", "projectName": "Old Roads", "countryCode": "KE"}}
EXTRACT = {"fields": {"reference": {"value": "KE-A-1-CW-RFB", "quote": "KE-A-1-CW-RFB"},
                      "description": {"value": "Rehabilitation of rural roads", "quote": "Rehabilitation of rural roads"},
                      "category": {"value": "Works", "quote": "Works"}, "method": {"value": "Request for Bids", "quote": "Request for Bids"},
                      "reviewType": {"value": "Prior", "quote": "Prior"}, "estimatedAmount": {"value": "5,000,000", "quote": "5,000,000"},
                      "noticeDate": {"value": None, "quote": ""},
                      "contractSignatureDate": {"value": "2027-09-15", "quote": "Contract signature 2027-09-15"}}}
JUDGE = {"result": "applies", "risk": "Late signing leaves works unfinished.", "similarity": "Both are rural road works in Kenya.",
         "reason": "Signing is planned for 2027-09-15.", "plan_quotes": ["Contract signature 2027-09-15"],
         "action": {"title": "Move signing earlier", "instruction": "Agree a signing date that leaves time to finish."}}


def model(judge: dict | Exception):
    def complete(system, user, **kw):
        if "PASSAGE FROM A PAST REPORT" in user:
            if isinstance(judge, Exception):
                raise judge
            return json.dumps(judge)
        return json.dumps(EXTRACT)
    return complete


@pytest.fixture(autouse=True)
def stubs(monkeypatch):
    monkeypatch.setattr(catalog, "get_package", lambda pid, similar=None, k=5: dict(PKG) if pid == PID else None)
    monkeypatch.setattr(lessons, "risks_and_lessons", lambda pid, assess: {"lessons": [LESSON]})


def run(judge=JUDGE, plan=lambda project_id: PLAN):
    return actions.package_actions(PID, SimpleNamespace(similar=None), plan=plan, complete=model(judge), assess=lambda b: {})


def test_blank_fields_are_listed_and_a_notice_date_counts_because_the_method_has_a_notice():
    out = run()
    assert [m["field"] for m in out["missing_fields"]] == ["planned_notice_or_invitation_date"] and out["unavailable_fields"] == []
    assert out["package_id"] == PID and out["project_id"] == "P1"


def test_a_lesson_that_applies_has_plan_words_an_action_and_both_sources():
    out = run()
    f, = out["findings"]
    assert f["applicability"] == "applies" and f["past_source_ids"] == ["past-1"] and f["package_source_ids"] == ["plan", "plan-1-1"]
    assert out["actions"] == [{"finding_id": "F1", "title": "Move signing earlier", "instruction": "Agree a signing date that leaves time to finish."}]
    by_id = {s["id"]: s for s in out["sources"]}
    assert by_id["past-1"]["url"] == "https://docs.example/icr.pdf" and by_id["plan-1-1"]["evidence"] == "Contract signature 2027-09-15"
    assert by_id["plan"]["url"] == PLAN.url


def test_applies_without_words_found_in_the_plan_is_not_accepted_and_has_no_action():
    out = run(JUDGE | {"plan_quotes": ["words that are not in the plan"]})
    assert out["findings"][0]["applicability"] == "insufficient_evidence" and out["actions"] == []


def test_does_not_apply_and_a_failing_model_never_give_an_action():
    assert run(JUDGE | {"result": "does_not_apply"})["actions"] == []
    out = run(RuntimeError("boom"))
    assert out["findings"][0]["applicability"] == "insufficient_evidence" and out["actions"] == []


def test_no_plan_or_no_row_for_the_package_is_unprocessable_and_an_unknown_package_is_none():
    def none(project_id):
        raise PlanUnavailable("the project has no public procurement plan")
    with pytest.raises(PlanUnavailable):
        run(plan=none)
    other = Plan("d9", None, None, "u", "Some other plan text. " * 3000, "txt")           # long, and never mentions the package
    with pytest.raises(PlanUnavailable):
        run(plan=lambda p: other)
    assert actions.package_actions("nope", SimpleNamespace(similar=None), plan=lambda p: PLAN, complete=model(JUDGE)) is None


def test_the_route_maps_the_errors(monkeypatch):
    def boom(pid, state, **kw):
        raise PlanUnavailable("no plan")
    monkeypatch.setattr(actions, "package_actions", boom)
    monkeypatch.setattr(routes, "state", lambda: SimpleNamespace(similar=None))
    assert routes.get_package_actions(PID).status_code == 422
    monkeypatch.setattr(actions, "package_actions", lambda pid, state, **kw: None)
    assert routes.get_package_actions("nope").status_code == 404
    def nomodel(pid, state, **kw):
        raise actions.NoModel("no language model is configured")
    monkeypatch.setattr(actions, "package_actions", nomodel)
    assert routes.get_package_actions(PID).status_code == 503


def test_the_newest_plan_is_read_from_its_text_file_and_kept(monkeypatch):
    plan_source.clear()
    calls = []
    monkeypatch.setattr(plan_source.published, "project_documents", lambda pid, t, limit=5: {"documents": [
        {"docId": "d9", "title": "Plan", "date": "2026-09-22", "pdfUrl": "https://x/p.pdf", "textUrl": "https://x/p.txt"}]})
    monkeypatch.setattr(plan_source, "_get", lambda url: calls.append(url) or (b"plan text " * 50))
    a, b = plan_source.latest_plan("P1"), plan_source.latest_plan("P1")
    assert a is b and calls == ["https://x/p.txt"] and a.url == "https://x/p.pdf" and a.format == "txt"
    plan_source.clear()
    monkeypatch.setattr(plan_source.published, "project_documents", lambda pid, t, limit=5: {"documents": []})
    with pytest.raises(PlanUnavailable):
        plan_source.latest_plan("P2")


def test_the_api_documentation_describes_the_actions_endpoint():
    from procintel.api.app import create_app
    spec = create_app().openapi()
    assert "/v1/packages/{package_id}/actions" in spec["paths"]
    props = spec["components"]["schemas"]["PackageActions"]["properties"]
    assert {"package_id", "project_id", "missing_fields", "unavailable_fields", "findings", "actions", "sources"} <= set(props)
