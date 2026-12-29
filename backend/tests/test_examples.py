"""The example items `python run.py sample` adds."""
import pytest
from fastapi.testclient import TestClient

from procintel.api.app import create_app
from procintel.core import paths
from procintel.datasource import sync
from procintel.datasource.parquet import ParquetSource
from procintel.workspace import examples, store

FILLED = ["plans", "notes", "tasks", "artifacts", "bookmarks", "watch-list", "saved-searches", "data", "queries",
          "comparisons", "extensions", "tags", "teams"]


@pytest.fixture
def client():
    result = sync.run(ParquetSource(paths.ROOT / "sample"), apply=True)
    assert result["status"] == "applied", result["error"]
    with TestClient(create_app()) as c:
        yield c


def test_every_list_has_something_and_a_second_run_adds_nothing(client):
    assert examples.add("local")
    counts = {}
    for name in FILLED:
        counts[name] = len(client.get(f"/v1/workspace/{name}").json()["items"])
    assert all(counts.values()), counts
    assert client.get("/v1/projects", params={"view": "mine"}).json()["items"]
    works = next(p for p in client.get("/v1/workspace/plans").json()["items"] if "works" in p["name"])
    assert client.get(f"/v1/workspace/plans/{works['id']}/sources").json()["items"]
    assert any(s["provider"] == "you" for s in client.get("/v1/geospatial/data").json()["sources"])
    assert not examples.add("local")
    assert len(client.get("/v1/workspace/plans").json()["items"]) == 2


def test_a_user_with_items_is_left_alone(client):
    store.create("note", "local", {"title": "Mine", "tags": [], "plan_id": None})
    assert not examples.add("local")
    assert client.get("/v1/workspace/plans").json()["items"] == []
