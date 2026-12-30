"""The portfolio and geospatial APIs, on the sample that comes with the repository (public data for P156634)."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from procintel.api.app import create_app
from procintel.core import paths
from procintel.datasource import sync
from procintel.datasource.parquet import ParquetSource
from procintel.portfolio import overview, store

TODAY = date(2026, 12, 28)
LEAD = "team.lead.a@example.com"   # made-up: the committed sample carries no real names


@pytest.fixture
def client():
    result = sync.run(ParquetSource(paths.ROOT / "sample"), apply=True)
    assert result["status"] == "applied", result["error"]
    with TestClient(create_app()) as c:
        yield c


def test_team_lead_sees_their_project(client):
    body = overview.portfolio(LEAD, "ttl", today=date(2026, 12, 28))
    assert body["context"]["projectIds"] == ["P156634"]
    from_packages = [a for a in body["activities"] if a["notice_count"] or a["contract_count"]]
    assert len(from_packages) == 283 and len(body["contracts"]) == 259
    assert len({a["package_id"] for a in body["activities"]}) == len(body["activities"]) > 283
    assert {w["basis"] for w in body["warnings"]} == {"rule"}
    assert "closing_date_passed" in {w["rule"] for w in body["warnings"]}


def test_missing_is_null_not_zero(client):
    body = client.get("/v1/portfolio", params={"view": "ttl", "projectId": "P156634"}).json()
    assert body["amendments"] is None and body["whatChanged"]["resolvedWarnings"] is None
    assert all(c["actual_progress_percent"] is None and c["owner"] is None for c in body["contracts"])
    assert {"amendments", "contractPhysicalProgress"} <= {c["item"] for c in body["coverage"]}


def test_milestones_come_from_the_plans(client):
    body = overview.portfolio("x", "ttl", "P156634", today=TODAY)
    steps = {m["milestoneId"]: m for m in body["milestones"]}
    assert len(steps) == len(body["milestones"])
    late = [m for m in steps.values() if m["status"] == "overdue"]
    assert late and all(m["plannedOn"] < m["asOf"] and not m["actualOn"] and m["daysLate"] > 0 for m in late)
    assert all(m["actualOn"] for m in steps.values() if m["status"] == "done")
    assert body["health"]["activitiesOverdue"] == len({m["packageId"] for m in late if m["obligation"] == "procurement"})
    signed = {a["package_id"] for a in body["activities"] if a["signed_on"]}
    assert not [m for m in late if m["packageId"] in signed and m["obligation"] == "procurement"]
    assert {w["severity"] for w in body["warnings"] if w["rule"] == "completion_overdue"} <= {"medium", "low"}
    documents = {d["evidenceId"] for d in body["documents"]}
    assert {m["evidenceId"] for m in steps.values() if m["evidenceId"]} <= documents
    cancelled = {a["package_id"] for a in body["activities"] if a["plan_status"] in ("Canceled", "Terminated")}
    assert cancelled and not cancelled & {m["packageId"] for m in late}
    assert all(w["packageId"] not in cancelled for w in body["warnings"] if w["rule"] == "no_award_published")


def test_an_open_deadline_is_upcoming_not_passed(client):
    body = overview.portfolio("x", "ttl", "P156634", today=date(2017, 1, 1))
    assert "passed_no_award" not in {m["status"] for m in body["milestones"]}


def test_disbursement_is_compared_at_the_same_date(client):
    [d] = client.get("/v1/portfolio", params={"view": "ttl", "projectId": "P156634"}).json()["disbursement"]
    assert d["comparedOn"] == "2026-06-30" and d["plannedUsd"] == pytest.approx(300_000_000, rel=0.01)
    assert 0 < d["actualUsd"] <= d["actualToDateUsd"]


def test_history_has_six_months_and_null_where_no_plan_covers(client):
    points = overview.portfolio("x", "ttl", "P156634", today=TODAY)["history"]
    assert [p["date"] for p in points] == ["2026-06-30", "2026-07-31", "2026-08-31", "2026-09-30", "2026-10-31", "2026-11-30"]
    assert all(p["actualDisbursementUsd"] for p in points)
    assert points[-1]["delayedActivities"] is None and points[0]["monitoredActivities"] == points[0]["coverage"]["activitiesWithAPlanThatRecent"]


def test_closing_date_follows_the_extension(client):
    p = client.get("/v1/projects/P156634").json()
    assert p["closingDate"] == "2026-10-31"


def test_filters(client):
    ask = lambda **f: client.get("/v1/portfolio", params={"view": "ttl", "projectId": "P156634", **f}).json()  # noqa: E731
    assert ask(country="KE")["context"]["projectIds"] == ["P156634"] and ask(country="FR")["activities"] == []
    two = ask(category=["Works", "Goods"])
    assert {a["category"] for a in two["activities"]} == {"Works", "Goods"}
    assert {w["severity"] for w in ask(severity="high")["warnings"]} == {"high"}
    assert client.get("/v1/portfolio", params={"view": "ttl", "stage": "nonsense"}).status_code == 400


def test_nobody_sees_anything_unassigned(client):
    body = client.get("/v1/portfolio", params={"view": "contract_manager"}).json()
    assert body["contracts"] == [] and body["activities"] == [] and body["context"]["note"]


def test_all_accessible_scope_is_explicit(client):
    body = client.get("/v1/portfolio", params={"view": "contract_manager", "scope": "all"}).json()
    assert body["context"]["scopeBasis"] == "all accessible records"
    assert body["context"]["projectIds"] == ["P156634"]
    assert len(body["contracts"]) == 259
    project_view = client.get("/v1/portfolio", params={"view": "ttl", "scope": "all", "period": "7"}).json()
    assert {w["warningId"] for w in body["warnings"]} == {w["warningId"] for w in project_view["warnings"]}
    assert any(w["status"] == "active" and w["raisedOn"] < project_view["whatChanged"]["since"] for w in body["warnings"])


def test_assigned_contract(client):
    one = client.get("/v1/portfolio", params={"view": "ttl", "projectId": "P156634"}).json()["contracts"][0]["contract_id"]
    assert client.put("/v1/assignments/local/contract", json={"ids": [one]}).status_code == 200
    body = client.get("/v1/portfolio", params={"view": "contract_manager"}).json()
    assert [c["contract_id"] for c in body["contracts"]] == [one]
    assert body["health"]["monitoredContracts"] == 1 and body["dependencies"] is None
    assert {w["contractId"] for w in body["warnings"] if w["packageId"]} <= {one}
    store.replace("local", "contract", [])


def test_no_individual_names(client):
    def every(kind):
        return [i for offset in (0, 200) for i in client.get("/v1/geospatial/records", params={
            "type": kind, "limit": 200, "offset": offset}).json()["items"]]
    people = [c for c in every("contracts") if c["is_individual"]]
    assert people and all(c["supplier_name"] is None and c["description"] is None for c in people)
    theirs = {c["organisation_id"] for c in people if c["organisation_id"]}
    assert all(s["name"] is None for s in every("suppliers") if s["supplierId"] in theirs)


def test_project_has_themes_and_lead_names_only(client):
    p = client.get("/v1/projects/P156634").json()
    assert p["themes"] and p["teamLeads"] == ["MADE-UP Team Lead A", "MADE-UP Team Lead B"]
    assert "@example.com" not in client.get("/v1/projects/P156634").text


def test_assignments_need_an_admin(client, monkeypatch):
    monkeypatch.setenv("PROCINTEL_AUTH", "local")
    monkeypatch.setenv("PROCINTEL_API_TOKEN", "t" * 30)
    bearer = {"Authorization": "Bearer " + "t" * 30}
    assert client.get("/v1/portfolio", params={"view": "ttl"}).status_code == 401
    assert client.put("/v1/assignments/x/project", json={"ids": []}, headers=bearer).status_code == 403
