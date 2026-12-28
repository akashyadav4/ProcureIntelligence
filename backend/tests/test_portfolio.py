"""The portfolio and geospatial APIs, on the sample that comes with the repository (public data for P156634)."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from procintel.api.app import create_app
from procintel.core import paths
from procintel.datasource import sync
from procintel.datasource.parquet import ParquetSource
from procintel.portfolio import overview, store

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
    assert len(body["activities"]) == 283 and len(body["contracts"]) == 259
    assert len({a["package_id"] for a in body["activities"]}) == 283
    assert {w["basis"] for w in body["warnings"]} == {"rule"}
    assert "closing_date_passed" in {w["rule"] for w in body["warnings"]}


def test_missing_is_null_not_zero(client):
    body = client.get("/v1/portfolio", params={"view": "ttl", "projectId": "P156634"}).json()
    assert body["health"]["activitiesOverdue"] is None and body["amendments"] is None
    assert "plannedMilestones" in {c["item"] for c in body["coverage"]}


def test_nobody_sees_anything_unassigned(client):
    body = client.get("/v1/portfolio", params={"view": "contract_manager"}).json()
    assert body["contracts"] == [] and body["activities"] == [] and body["context"]["note"]


def test_assigned_contract(client):
    one = client.get("/v1/portfolio", params={"view": "ttl", "projectId": "P156634"}).json()["contracts"][0]["contract_id"]
    assert client.put("/v1/assignments/local/contract", json={"ids": [one]}).status_code == 200
    body = client.get("/v1/portfolio", params={"view": "contract_manager"}).json()
    assert [c["contract_id"] for c in body["contracts"]] == [one]
    assert body["health"]["monitoredContracts"] == 1
    store.replace("local", "contract", [])


def test_no_individual_names(client):
    contracts = client.get("/v1/geospatial").json()["contracts"]
    people = [c for c in contracts if c["is_individual"]]
    assert people and all(c["supplier_name"] is None and c["description"] is None for c in people)


def test_project_has_themes_and_lead_names_only(client):
    p = client.get("/v1/projects/P156634").json()
    assert p["themes"] and p["teamLeads"] == ["MADE-UP Team Lead A", "MADE-UP Team Lead B"]
    assert "@example.com" not in client.get("/v1/projects/P156634").text


def test_geospatial(client):
    body = client.get("/v1/geospatial").json()
    assert body["context"]["mappedProjectIds"] == ["P156634"] and body["events"] is None
    assert len(body["locations"]) == 18 and all(x["is_approximate"] for x in body["locations"])
    impl = client.get("/v1/geospatial/projects/P156634/implementation").json()
    assert impl["sites"] is None and impl["overview"]["actualProgressPercent"] is None
    assert client.get("/v1/geospatial/projects/P000000/implementation").status_code == 404
    assert len(client.get("/v1/geospatial/data").json()["sources"]) == 7
    assert client.get("/v1/geospatial/data", params={"sourceId": "package_view"}).status_code == 200
    assert client.get("/v1/geospatial/data", params={"sourceId": "users"}).status_code == 404
    assert client.post("/v1/geospatial/ask").status_code == 501


def test_assignments_need_an_admin(client, monkeypatch):
    monkeypatch.setenv("PROCINTEL_AUTH", "local")
    monkeypatch.setenv("PROCINTEL_API_TOKEN", "t" * 30)
    bearer = {"Authorization": "Bearer " + "t" * 30}
    assert client.get("/v1/portfolio", params={"view": "ttl"}).status_code == 401
    assert client.put("/v1/assignments/x/project", json={"ids": []}, headers=bearer).status_code == 403
