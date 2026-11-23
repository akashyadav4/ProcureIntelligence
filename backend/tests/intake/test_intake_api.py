"""The intake switch through the API: every way in is refused while it is off; admins switch it."""
import pytest

from procintel.core import intake, paths

pytestmark = pytest.mark.skipif(not paths.DB_PATH.exists(), reason="needs data/procintel.duckdb")


@pytest.fixture
def client(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from procintel.api.app import app
    monkeypatch.setattr(paths, "OPS_DB", tmp_path / "ops.duckdb")
    with TestClient(app, client=("127.0.0.1", 5000)) as c:   # the local admin client (sign-in is off in tests)
        yield c


def test_admins_switch_intake_off_and_on(client):
    assert client.get("/data/intake").json()["on"] is True
    r = client.post("/data/intake", json={"on": False, "reason": "data owner review"}).json()
    assert r["on"] is False and r["reason"] == "data owner review" and r["by"]
    assert intake.is_on() is False
    o = client.get("/data/overview").json()
    assert o["intake"]["on"] is False
    ups = [n for n in o["graph"]["nodes"] if n["layer"] == "upstream"]
    assert ups and all(n["status"] == "off" for n in ups)
    assert not any(e["active"] for e in o["graph"]["edges"] if e["from"].startswith("conn:"))
    assert client.post("/data/intake", json={"on": True}).json()["on"] is True


def test_admins_get_the_api_description_even_with_public_docs_off(client):
    spec = client.get("/v1/data/openapi").json()                  # the old path without /v1 answers the same
    assert client.get("/data/openapi").json()["paths"].keys() == spec["paths"].keys()
    assert "/v1/data/overview" in spec["paths"] and "/v1/data/openapi" not in spec["paths"]


def test_every_way_in_is_refused_while_off(client):
    intake.set_on(False, "tester", "test")
    r = client.post("/connectors/Notice/webhook", json={"items": []})
    assert r.status_code == 503 and r.headers["retry-after"] == str(intake.RETRY_AFTER)
    assert "intake is switched off" in r.json()["error"]
    r = client.post("/intake/uploads", files={"file": ("report.txt", b"some text", "text/plain")})
    assert r.status_code == 409
    r = client.post("/media", files={"file": ("p.jpg", b"\xff\xd8\xff", "image/jpeg")}, data={"projectId": "P1"})
    assert r.status_code == 409
    assert client.post("/pipeline/detect").status_code == 409
    assert client.post("/data/sync", json={"source": "parquet"}).status_code == 409
    assert client.get("/options").status_code == 200                                # answers keep working
