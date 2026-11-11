"""The admin data endpoints (procintel.api.routes.data) on the real database; sign-in is off in tests (conftest)."""
import pytest

from procintel.core import paths

pytestmark = pytest.mark.skipif(not paths.DB_PATH.exists(), reason="needs data/procintel.duckdb")


@pytest.fixture
def client(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from procintel.api.app import app
    monkeypatch.setattr(paths, "OPS_DB", tmp_path / "ops.duckdb")
    with TestClient(app, client=("127.0.0.1", 5000)) as c:   # the local admin client (sign-in is off)
        yield c


def test_overview_shows_every_layer_and_the_flow(client):
    o = client.get("/data/overview").json()
    assert o["selectedSource"] == "local"
    assert {s["name"] for s in o["sources"]} == {"local", "parquet", "databricks"}
    local = next(s for s in o["sources"] if s["name"] == "local")
    assert local["lastCheck"]["ok"] and local["lastCheck"]["counts"]["fail"] == 0
    ids = {n["id"] for n in o["graph"]["nodes"]}
    assert {"ingest", "lakehouse", "src:local", "contract", "sync", "serving", "api"} <= ids
    assert all(e["from"] in ids and e["to"] in ids for e in o["graph"]["edges"])
    assert len(o["contract"]["tables"]) == 24


def test_checking_an_unconfigured_source_reports_why(client, monkeypatch):
    monkeypatch.delenv("PROCINTEL_PARQUET_DIR", raising=False)
    r = client.post("/data/sources/parquet/check").json()
    assert r["ok"] is False and "PROCINTEL_PARQUET_DIR" in r["error"]
    assert client.post("/data/sources/nope/check").status_code == 404


def test_a_sync_is_queued_as_a_job(client):
    r = client.post("/data/sync", json={"source": "parquet", "apply": False}).json()
    assert r["queued"]
    from procintel.jobs import store
    job = next(j for j in store.recent(5) if j["id"] == r["queued"])
    assert job["kind"] == "sync" and job["params"] == {"source": "parquet", "apply": False}
    assert client.post("/data/sync", json={"source": "nope"}).status_code == 404
    assert client.get("/data/syncs").json() == {"syncs": []}


def test_the_overview_still_answers_once_a_sync_has_run(client, tmp_path):
    from pathlib import Path
    from procintel.core import paths
    from procintel.datasource import sync
    from procintel.datasource.parquet import ParquetSource
    s = ParquetSource(Path(__file__).resolve().parents[1] / "fixtures" / "reference")
    sync.run(s, apply=False, ops_db=paths.OPS_DB)   # a dry run: logged, nothing changed
    s.close()
    o = client.get("/data/overview")
    assert o.status_code == 200
    node = next(n for n in o.json()["graph"]["nodes"] if n["id"] == "sync")
    assert node["status"] == "ok" and "dry-run from parquet" in node["detail"]
