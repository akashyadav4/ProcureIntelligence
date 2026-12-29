"""Sync from a folder of gold tables, then the API."""
import shutil

import duckdb
import pytest
from fastapi.testclient import TestClient

from procintel.api.app import create_app
from procintel.api.routes.pending import PENDING
from procintel.core import paths
from procintel.datasource import sync
from procintel.datasource.parquet import ParquetSource

ROW = ("'P156634' AS project_id, 'Water and Sanitation Development Project' AS name, 'KE' AS country_code, "
       "'Kenya' AS country_name, 'Eastern and Southern Africa' AS region, 'Water Supply' AS sector, "
       "'Investment Project Financing' AS lending_instrument, 300000000.0::DOUBLE AS commitment_usd, "
       "DATE '2017-04-26' AS approval_date, DATE '2025-10-31' AS closing_date, 'Active' AS status, "
       "NULL::VARCHAR AS implementing_agency, 'projects_api' AS _source, 'P156634' AS _source_ref, now() AS _ingested_at, "
       "now() AS _as_of, now() AS _public_from, true AS _public_from_estimated, 'public' AS _classification, "
       "'x' AS _row_hash, 'load' AS _load_id")


def gold(folder, select=ROW):
    folder.mkdir(exist_ok=True)
    con = duckdb.connect()
    con.execute(f"COPY (SELECT {select}) TO '{folder / 'project_profile.parquet'}' (FORMAT parquet)")
    con.close()
    for other in (paths.ROOT / "sample").glob("*.parquet"):   # the other gold tables, from the committed sample
        if other.name != "project_profile.parquet":
            shutil.copy(other, folder / other.name)
    return ParquetSource(folder)


@pytest.fixture
def client(tmp_path):
    assert sync.run(gold(tmp_path / "gold"), apply=True)["status"] == "applied"
    with TestClient(create_app()) as c:
        yield c


def test_dry_run_changes_nothing(tmp_path):
    assert sync.run(gold(tmp_path / "gold"))["status"] == "dry-run"
    assert not paths.DB_PATH.exists()


def test_sync_refuses_data_that_breaks_the_contract(tmp_path, client):
    r = sync.run(gold(tmp_path / "bad", ROW.replace("'Kenya' AS country_name", "1 AS country_name")), apply=True)
    assert r["status"] == "refused" and "country_name" in r["error"]
    assert client.get("/v1/projects/P156634").json()["country"]["name"] == "Kenya"


def test_projects(client):
    body = client.get("/v1/projects", params={"q": "water", "country": "ke"}).json()
    assert body["total"] == 1
    p = client.get("/v1/projects/P156634").json()
    assert (p["approvedOn"], p["closingDate"], p["commitmentUsd"]) == ("2017-04-26", "2026-10-31", 300000000.0)   # extended: from the progress reports
    assert client.get("/v1/projects", params={"active": True}).json()["total"] == 0
    assert client.get("/v1/projects/P000000").status_code == 404


def test_no_data_yet():
    with TestClient(create_app()) as c:
        assert c.get("/health").json() == {"ok": True, "hasData": False}
        assert c.get("/v1/projects").status_code == 503


def test_every_pending_endpoint_answers_not_available(client):
    for method, path, _ in PENDING:
        url = "/v1" + path.replace(":path}", "}").replace("{", "").replace("}", "")
        r = client.request(method, url)
        assert (r.status_code, r.json().get("code")) == (501, "not_available"), (method, path, r.status_code)


def test_removed_endpoints_are_gone(client):
    assert client.get("/v1/pipeline").status_code == 404


def test_sign_in_is_required(client, monkeypatch):
    monkeypatch.setenv("PROCINTEL_AUTH", "local")
    assert client.get("/v1/projects").status_code == 401
    assert client.get("/v1/dashboard").status_code == 401
    monkeypatch.setenv("PROCINTEL_API_TOKEN", "t" * 30)
    bearer = {"Authorization": "Bearer " + "t" * 30}
    assert client.get("/v1/projects", headers=bearer).status_code == 200
    assert client.get("/v1/auth/users", headers=bearer).status_code == 403


def test_accounts(client, monkeypatch):
    monkeypatch.setenv("PROCINTEL_AUTH", "local")
    from procintel.auth import service
    service.create_user("boss", "a-long-test-passphrase-1", "admin")
    r = client.post("/v1/auth/login", json={"username": "boss", "password": "a-long-test-passphrase-1"})
    assert r.status_code == 200
    token = r.cookies["procintel_session"]
    client.cookies.set("procintel_session", token)
    assert client.get("/v1/auth/me").json()["role"] == "admin"
    new = {"username": "ann", "password": "another-long-passphrase-2", "role": "planner"}
    assert client.post("/v1/auth/users", json=new).status_code == 200
    assert client.delete("/v1/auth/users/ann").status_code == 200
