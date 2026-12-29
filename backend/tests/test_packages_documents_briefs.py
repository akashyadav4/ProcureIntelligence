"""Packages, documents, search and briefs on the sample data."""
import pytest
from fastapi.testclient import TestClient

from procintel.api.app import create_app
from procintel.auth import service
from procintel.chat import agent
from procintel.core import paths
from procintel.datasource import sync
from procintel.datasource.parquet import ParquetSource

P = "P156634"


@pytest.fixture
def client():
    result = sync.run(ParquetSource(paths.ROOT / "sample"), apply=True)
    assert result["status"] == "applied", result["error"]
    with TestClient(create_app()) as c:
        yield c


def timelines(client):
    return client.get(f"/v1/projects/{P}/package-timelines").json()


def test_every_call_of_every_package_answers(client):
    listed = timelines(client)
    assert listed["count"] == len(listed["packages"]) > 100
    for timeline in listed["packages"][::20]:
        package = timeline["packageId"]
        for path in ("", "/timeline", "/risks-and-lessons", "/map"):
            r = client.get(f"/v1/packages/{package}{path}")
            assert r.status_code == 200 and r.json()["packageId"] == package, (path, package, r.text)
        assert client.get(f"/v1/packages/{package}/actions").status_code in (200, 422)
    assert client.get(f"/v1/packages/{P}/nothing").status_code == 404
    assert client.get("/v1/projects/P000000/package-timelines").status_code == 404


def test_package_values_come_from_the_records(client):
    signed = next(t for t in timelines(client)["packages"] if any(
        s["key"] == "tender_to_signing" and s["actualDays"] is not None for s in t["stages"]))
    package = signed["packageId"]
    assert all(s["predictedDays"] is None for s in signed["stages"])
    detail = client.get(f"/v1/packages/{package.replace('/', '%2F')}", params={"comparables": 3}).json()
    assert detail["status"] in ("active", "finished") and detail["awardDate"] and len(detail["comparables"]) <= 3
    assert package not in [c["packageId"] for c in detail["comparables"]]
    unplanned = client.get(f"/v1/packages/{package}/timeline", params={"planned": False}).json()
    assert unplanned["plan"] is None and all(m["plannedDate"] is None for m in unplanned["milestones"])
    review = client.get(f"/v1/packages/{package}/risks-and-lessons").json()
    assert review["lessons"] == [] and review["caveats"]
    shown = client.get(f"/v1/packages/{package}/map", params={"includeSatellite": True}).json()
    assert all(f["properties"]["scope"] == "project" for f in shown["sites"]["features"])
    assert shown["layers"]["satellite"]["status"] == "unavailable"
    assert client.get(f"/v1/packages/{package}/map", params={"asOf": "2999-01-01"}).status_code == 422
    early = client.get(f"/v1/packages/{package}/map", params={"asOf": "1990-01-01"}).json()
    assert early["snapshotStatus"] == "unavailable" and early["sites"]["features"] == []


def test_documents_and_files(client):
    page = client.get("/v1/documents", params={"limit": 5}).json()
    assert len(page["items"]) == 5 and page["next_cursor"]
    found = page["items"][0]["id"]
    assert client.get(f"/v1/documents/{found}").json()["passages"] == []
    quoted = next(i for i in client.get("/v1/documents", params={"limit": 200}).json()["items"]
                  if client.get(f"/v1/documents/{i['id']}").json()["passages"])
    assert client.get(f"/v1/documents/{quoted['id']}").json()["passages"][0]["locator"].startswith("Page")
    assert client.patch(f"/v1/documents/{found}", json={"tags": ["read"]}).json()["tags"] == ["read"]
    assert [d["id"] for d in client.get("/v1/documents", params={"tag": "read"}).json()["items"]] == [found]
    assert client.patch(f"/v1/documents/{found}", json={"plan_id": "nothing"}).status_code == 404
    opened = client.get(f"/v1/documents/{found}/content", follow_redirects=False)
    assert opened.status_code == 307 and "worldbank.org" in opened.headers["location"]
    assert client.get("/v1/documents/nothing").status_code == 404
    up = client.post("/v1/files", files={"file": ("../../costs.csv", b"a,b\n1,2\n")})
    assert up.status_code == 201 and up.json()["name"] == "costs.csv" and up.json()["size_bytes"] == 8
    assert client.post("/v1/files", files={"file": ("run.sh", b"x")}).status_code == 415
    assert client.post("/v1/files", files={"file": ("empty.csv", b"")}).status_code == 422
    art = client.post("/v1/workspace/artifacts", json={"name": "Costs", "kind": "file", "file_id": up.json()["file_id"]})
    assert art.status_code == 201 and art.json()["text"] == "costs.csv"


def test_search(client, monkeypatch):
    by_id = client.get("/v1/search", params={"q": P}).json()
    assert by_id["exact_match"]["id"] == P
    found = client.get("/v1/search", params={"q": "How long does water supply take in Kenya?"}).json()
    assert found["items"] and found["type_counts"]
    docs = client.get("/v1/search", params={"q": "water", "type": "document", "limit": 3}).json()
    assert len(docs["items"]) == 3 and all(i["document_id"] for i in docs["items"])
    assert client.get("/v1/search", params={"q": "water", "country": "ZZ"}).json()["items"] == []
    assert client.get("/v1/search", params={"q": "water", "practice": "x"}).status_code == 422

    def turn(question, history, about="", today=None):
        yield "status", "thinking"
        yield "answer", {"status": "answered", "text": "One [1].", "citations": [{"number": 1}], "rows": [], "lookups": 1}

    monkeypatch.setattr(agent, "run", turn)
    answer = client.post("/v1/search/answer", json={"q": "How many packages?"}).json()
    assert answer["status"] == "answered" and answer["claim_id"] and answer["blocks"] == []


def test_review_and_sign_off(client, monkeypatch):
    monkeypatch.setenv("PROCINTEL_AUTH", "local")
    monkeypatch.setenv("PROCINTEL_COOKIE_SECURE", "0")
    for name in ("owner", "reviewer", "other"):
        service.create_user(name, "a-long-test-password-1", "planner")

    def sign_in(name):
        client.cookies.clear()
        assert client.post("/v1/auth/login", json={"username": name, "password": "a-long-test-password-1"}).status_code == 200

    sign_in("owner")
    plan = client.post("/v1/workspace/plans", json={"sector": "Water", "user_role": "ttl", "country": "KE"}).json()
    brief = client.post("/v1/briefs", json={"plan_id": plan["id"]}).json()
    url = f"/v1/briefs/{brief['id']}"
    assert client.post("/v1/briefs", json={"plan_id": plan["id"]}).json()["id"] == brief["id"]
    assert brief["status"] == "draft" and len(brief["sections"]) == 5 and brief["unavailable"]
    etag = client.get(url).headers["etag"]
    assert client.post(url + "/sign-off", headers={"If-Match": etag}).json()["code"] == "reviews_incomplete"
    assert client.post(url + "/reviews", json={"reviewer_id": "owner"}).status_code == 422
    assert client.post(url + "/reviews", json={"reviewer_id": "nobody"}).status_code == 422
    review = client.post(url + "/reviews", json={"reviewer_id": "reviewer", "message": "Please look"}).json()
    decision = f"{url}/reviews/{review['id']}"
    assert client.patch(decision, json={"status": "approved"}).status_code == 403

    sign_in("other")
    assert client.get(url).status_code == 404
    sign_in("reviewer")
    assert client.get(url).status_code == 200
    assert client.patch(decision, json={"status": "changes_requested"}).status_code == 422
    assert client.patch(decision, json={"status": "approved"}).json()["status"] == "approved"
    assert client.post(url + "/sign-off", headers={"If-Match": client.get(url).headers["etag"]}).status_code == 403

    sign_in("owner")
    assert client.post(url + "/sign-off", headers={"If-Match": etag}).status_code == 412
    signed = client.post(url + "/sign-off", headers={"If-Match": client.get(url).headers["etag"]}).json()
    assert signed["status"] == "signed" and signed["signatures"][-1]["status"] == "signed"
    section = f"/v1/workspace/plans/{plan['id']}/sections/scope"
    held = client.get(f"/v1/workspace/plans/{plan['id']}/sections").json()["items"][0]
    assert client.patch(section, json={"content": "late"}, headers={"If-Match": held["etag"]}).status_code == 409
    export = client.post(url + "/export", json={"format": "docx"}).json()
    assert client.get(export["download_url"]).content[:2] == b"PK"
    assert client.post(url + "/versions").json()["version"] == 2
    assert client.patch(section, json={"content": "new"}, headers={"If-Match": held["etag"]}).status_code == 200
    first = client.get(url, params={"version": 1}).json()
    assert first["status"] == "signed" and first["sections"][0]["content"] == ""
