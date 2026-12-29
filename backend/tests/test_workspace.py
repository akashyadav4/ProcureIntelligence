"""The My Workspace API: what a user saves, and what the sample data can and cannot say."""
import io
import zipfile
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from procintel.api.app import create_app
from procintel.core import paths
from procintel.datasource import sync
from procintel.datasource.parquet import ParquetSource

W = "/v1/workspace"


@pytest.fixture
def client():
    result = sync.run(ParquetSource(paths.ROOT / "sample"), apply=True)
    assert result["status"] == "applied", result["error"]
    with TestClient(create_app()) as c:
        yield c


def add_plan(client, **more):
    body = {"sector": "Water", "user_role": "ttl", "country": "KE", **more}
    made = client.post(W + "/plans", json=body)
    assert made.status_code == 201, made.text
    return made


def test_notes_tasks_and_tags(client):
    note = client.post(W + "/notes", json={"body": "Ask for the dates", "tags": ["follow up"], "make_task": {}}).json()
    assert note["title"] == "Ask for the dates" and note["task_id"]
    assert client.get(f"{W}/tasks/{note['task_id']}").json()["status"] == "open"
    assert client.patch(f"{W}/tasks/{note['task_id']}", json={"status": "done"}).json()["status"] == "done"
    assert client.get(W + "/tags").json()["items"] == [{"name": "follow up", "item_count": 1}]
    assert client.patch(f"{W}/notes/{note['id']}", json={"body": "Changed"}).json()["body"] == "Changed"
    assert client.delete(f"{W}/notes/{note['id']}").status_code == 204
    assert client.get(f"{W}/notes/{note['id']}").status_code == 404
    assert client.get(f"{W}/tasks/{note['task_id']}").json()["note_id"] is None


def test_errors_have_one_shape(client):
    missing = client.get(W + "/notes/nothing")
    assert missing.headers["content-type"] == "application/problem+json"
    assert missing.json()["code"] == "not_found" and missing.json()["status"] == 404
    bad = client.post(W + "/notes", json={})
    assert bad.status_code == 422 and bad.json()["errors"][0]["field"] == "body"
    assert client.get(W + "/notes", params={"cursor": "%%%"}).status_code == 422
    assert client.patch(W + "/tasks/nothing", json={"status": "done"}).status_code == 404
    refused = client.post(W + "/notes", json={"body": "x", "make_task": {"assignee_id": "someone-else"}})
    assert refused.json()["code"] == "data_not_available" and client.get(W + "/notes").json()["items"] == []


def test_sign_in_is_required_and_records_are_private(client, monkeypatch):
    monkeypatch.delenv("PROCINTEL_AUTH")
    denied = client.get(W + "/notes")
    assert denied.status_code == 401 and denied.json()["code"] == "not_signed_in"
    token = "t" * 32
    monkeypatch.setenv("PROCINTEL_API_TOKEN", token)
    as_token = {"Authorization": f"Bearer {token}"}
    note = client.post(W + "/notes", json={"body": "mine"}, headers=as_token).json()
    monkeypatch.setenv("PROCINTEL_AUTH", "off")     # now the caller is "local", another user
    assert client.get(f"{W}/notes/{note['id']}").status_code == 404


def test_paging(client):
    for n in range(3):
        client.post(W + "/notes", json={"body": f"note {n}"})
    first = client.get(W + "/notes", params={"limit": 2}).json()
    rest = client.get(W + "/notes", params={"limit": 2, "cursor": first["next_cursor"]}).json()
    assert [len(first["items"]), len(rest["items"])] == [2, 1] and rest["next_cursor"] is None


def test_plan_edits_need_the_current_etag(client):
    made = add_plan(client)
    url, tag = f"{W}/plans/{made.json()['id']}", made.headers["etag"]
    assert client.patch(url, json={"step": "decide"}).status_code == 422
    changed = client.patch(url, json={"target_date": "2027-12-01"}, headers={"If-Match": tag})
    assert changed.status_code == 200 and changed.json()["planned_duration_months"] >= 0
    assert client.patch(url, json={"step": "decide"}, headers={"If-Match": tag}).status_code == 412
    section = client.get(url + "/sections").json()["items"][0]
    saved = client.patch(f"{url}/sections/scope", json={"content": "Pipes"}, headers={"If-Match": section["etag"]})
    assert saved.json()["content"] == "Pipes"
    again = client.patch(f"{url}/sections/scope", json={"complete": True}, headers={"If-Match": section["etag"]})
    assert again.status_code == 412


def test_plan_steps_answer_from_the_data_and_say_what_is_missing(client):
    url = f"{W}/plans/{add_plan(client).json()['id']}"
    market = client.get(url + "/market").json()
    assert market["suppliers"] and market["supplier_shares"] and market["reference_prices"] == []
    assert market["suppliers"][0]["debarment_status"] is None
    assert "reference_prices" in {u["item"] for u in market["unavailable"]}
    assert client.get(url + "/methods").json()["options"]
    timeline = client.get(url + "/timeline").json()
    assert timeline["predicted"] and timeline["verdict"] is None and timeline["comparable_project_count"] == 1
    assert client.get(url + "/risks").json()["overall"] is None
    for path in ("/lessons", "/sections/scope/suggestions"):
        answer = client.get(url + path).json()
        assert answer["items"] == [] and answer["unavailable"]
    check = client.post(url + "/plan-check")
    assert check.status_code == 202 and check.json()["status"] == "failed" and check.json()["unavailable"]
    assert client.get(f"{url}/checks/{check.json()['id']}").status_code == 200


def test_another_country_gets_nothing_from_this_one(client):
    url = f"{W}/plans/{add_plan(client, country='TZ').json()['id']}"
    market = client.get(url + "/market").json()
    assert market["suppliers"] == [] and market["method_results"] == []
    assert client.get(url + "/methods").json()["options"] == []
    assert client.get(url + "/timeline").json()["predicted"] is None


def test_export_is_a_word_file(client):
    url = f"{W}/plans/{add_plan(client, name='A & B <plan>').json()['id']}"
    made = client.post(url + "/export", json={"format": "docx"}).json()
    assert made["status"] == "done" and client.get(f"/v1/exports/{made['id']}").json() == made
    content = client.get(made["download_url"]).content
    assert b"A &amp; B &lt;plan&gt;" in zipfile.ZipFile(io.BytesIO(content)).read("word/document.xml")
    assert client.post(url + "/export", json={"format": "pdf"}).json()["status"] == "failed"


def test_saved_records_name_real_data(client):
    contract = client.get("/v1/geospatial/records", params={"type": "contracts"}).json()["items"][0]
    made = client.post(W + "/bookmarks", json={"target_type": "contract", "target_id": contract["contract_id"]})
    assert made.status_code == 201 and made.json()["title"]
    again = client.post(W + "/bookmarks", json={"target_type": "contract", "target_id": contract["contract_id"]})
    assert again.status_code == 409
    assert client.post(W + "/watch-list", json={"target_type": "project", "target_id": "P000000"}).status_code == 404
    lesson = client.post(W + "/bookmarks", json={"target_type": "lesson", "target_id": "1"})
    assert lesson.json()["code"] == "data_not_available"


def test_projects_keeps_its_shape_and_adds_the_short_one(client):
    body = client.get("/v1/projects").json()
    assert body["total"] == 1 and body["projects"][0]["projectId"] == body["items"][0]["id"] == "P156634"
    assert body["next_cursor"] is None and client.get("/v1/projects", params={"view": "mine"}).json()["items"] == []
    client.put("/v1/assignments/local/project", json={"ids": ["P156634"]})
    assert len(client.get("/v1/projects", params={"view": "mine"}).json()["items"]) == 1
    teams = client.get(W + "/teams").json()["items"]
    assert teams and "email" not in str(teams) and "@" not in str(teams)


def test_home_comparisons_and_the_rest(client):
    plans = [add_plan(client).json()["id"] for _ in range(2)]
    home = client.get(W).json()
    assert home["counts"]["active_plans"] == 2 and home["continue_plan"] and home["attention"] == []
    made = client.post(W + "/comparisons", json={"kind": "plans", "item_ids": plans})
    assert made.status_code == 201 and made.json()["rows"]
    assert client.post(W + "/comparisons", json={"kind": "scenarios", "item_ids": plans}).status_code == 422
    for path in ("/v1/risk", W + "/recommendations"):
        answer = client.get(path).json()
        assert answer["items"] == [] and answer["unavailable"]
    assert client.get(W + "/recommendations/x").status_code == 404
    view = client.post(W + "/data", json={"name": "v", "display": "table",
                                          "definition": {"dataset": "contracts", "measure": "value", "group_by": "method"}}).json()
    assert view["unavailable"] and client.delete(f"{W}/data/{view['id']}").status_code == 204
    extension = client.post(W + "/extensions", json={"type": "data", "name": "mine", "visibility": "only_me"}).json()
    base = f"{W}/extensions/{extension['id']}"
    assert extension["status"] == "needs_review" and client.get(base + "/validation").json()["status"] == "failed"
    assert client.get(base + "/matches").json()["items"] == [] and client.get(base + "/usage").json()["items"] == []
    assert client.put(base + "/matches/x/decision", json={"decision": "same"}).status_code == 404


def test_first_requests_arriving_together_do_not_clash(client):
    """On a fresh install several requests create the app tables at once."""
    with ThreadPoolExecutor(16) as pool:
        codes = set(pool.map(lambda i: client.get([W + "/teams", "/v1/projects?view=mine", W][i % 3]).status_code, range(96)))
    assert codes == {200}
