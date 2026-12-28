"""The geospatial API on the committed sample (public data for P156634)."""
import json
from datetime import date

import pytest
from fastapi.testclient import TestClient

from procintel.api.app import create_app
from procintel.core import paths
from procintel.datasource import sync
from procintel.datasource.parquet import ParquetSource
from procintel.geospatial import implementation
from procintel.portfolio import plans

IMPL = "/v1/geospatial/projects/P156634/implementation"


@pytest.fixture
def client():
    result = sync.run(ParquetSource(paths.ROOT / "sample"), apply=True)
    assert result["status"] == "applied", result["error"]
    with TestClient(create_app()) as c:
        yield c


def get(client, **params):
    r = client.get("/v1/geospatial", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def ask(client, question, **more):
    r = client.post("/v1/geospatial/ask", json={"question": question, **more})
    assert r.status_code == 200, r.text
    return r.json()


def test_default_map(client):
    body = get(client)
    assert body["context"]["mappedProjectIds"] == ["P156634"] and body["results"]["entityType"] == "projects"
    assert len(body["locations"]) == 18 and all(x["is_approximate"] for x in body["locations"])
    assert body["projects"][0]["implementationStatus"] == "Satisfactory"


@pytest.mark.parametrize("subject", ["projects", "countries", "regions", "packages", "suppliers", "locations", "events"])
def test_every_subject_has_results(client, subject):
    results = get(client, subject=subject)["results"]
    assert results["entityType"] == subject and results["total"] == len(results["items"]) > 0


def test_filters_agree_with_the_records(client):
    body = get(client, subject="packages", category="Works", minValueUsd=1_000_000, place="Kwale")
    assert body["packages"] and body["results"]["total"] == len(body["packages"])
    assert all(k["category"] == "Works" and (k["contract_value_usd"] or k["estimated_usd"]) >= 1e6 for k in body["packages"])
    assert {x["name"] for x in body["locations"]} == {"Kwale"}
    assert {c["package_id"] for c in body["contracts"]} <= {k["package_id"] for k in body["packages"]}
    assert get(client, region="Nowhere")["projects"] == []


def test_custom_rules(client):
    rule = {"name": "Either", "match": "any", "conditions": [{"field": "category", "op": "is", "value": "Works"},
                                                             {"field": "method", "op": "is", "value": "RFQ"}]}
    found = get(client, subject="packages", rules=json.dumps([rule]))["packages"]
    assert found and all(k["category"] == "Works" or k["method_code"] == "RFQ" for k in found)
    everything = get(client, subject="packages")["results"]["total"]
    assert len(found) < everything == get(client, subject="packages", rules=json.dumps([{**rule, "enabled": False}]))["results"]["total"]
    for wrong in ("nonsense", "[1]", json.dumps([{"conditions": []}]), json.dumps([{"conditions": [{"field": "x", "op": "is", "value": "y"}]}]),
                  json.dumps([{"conditions": [{"field": "valueUsd", "op": "at_least", "value": "many"}]}])):
        r = client.get("/v1/geospatial", params={"rules": wrong})
        assert r.status_code == 400 and r.json()["error"]


def test_bounds_and_past_date(client):
    coast = get(client, subject="locations", bounds="38,-5,41,-2")
    assert 0 < len(coast["locations"]) < 18 and all(x["latitude"] <= -2 for x in coast["locations"])
    assert client.get("/v1/geospatial", params={"bounds": "1,2,3"}).status_code == 400
    past = get(client, subject="packages", asOf="2020-01-01")
    assert past["contracts"] and all(c["signed_on"] <= "2020-01-01" for c in past["contracts"])
    assert past["warnings"] == [] and past["projects"][0]["latestProgressOn"] <= "2020-01-01"


def test_relationships_are_inferred_and_resolve(client):
    body = get(client)
    packages, places = {k["package_id"] for k in body["packages"]}, {x["location_id"] for x in body["locations"]}
    assert body["relationships"] and all(r["basis"] == "inferred" and r["fromId"] in packages and r["toId"] in places
                                         for r in body["relationships"])


def test_implementation(client):
    body = client.get(IMPL).json()
    assert body["overview"]["actualProgressPercent"] == 90 and "90 percent" in body["overview"]["progressStatement"]
    assert body["overview"]["plannedProgressPercent"] is None and body["imagery"] is None
    assert len(body["history"]["reports"]) == 20 and body["latestDevelopment"]["reportNo"] == 20
    wajir = next(s for s in body["sites"] if s["name"] == "Wajir District")
    assert wajir["status"] == "in_progress" and wajir["observationIds"] and wajir["activityIds"]
    assert "completed" not in {s["status"] for s in body["sites"]}      # one finished work does not complete an area
    documents = {d["evidenceId"] for d in body["documents"]}
    assert {o["evidenceId"] for o in body["latestDevelopment"]["observations"]} <= documents
    assert all(a["actualQuantity"] is None for a in body["activities"])
    assert client.get("/v1/geospatial/projects/P000000/implementation").status_code == 404


def test_implementation_at_a_past_date(client):
    body = client.get(IMPL, params={"asOf": "2024-01-01", "compareTo": "2022-01-01"}).json()
    assert body["latestDevelopment"]["reportNo"] == 13 and body["context"]["comparedWith"] == "2021-12-14"
    assert body["overview"]["actualProgressPercent"] is None
    assert implementation.view("P156634", as_of="2015-01-01", today=date(2026, 12, 28))["latestDevelopment"] is None


def test_data_catalog(client):
    body = client.get("/v1/geospatial/data").json()
    assert len(body["sources"]) == 16 and all(s["available"] for s in body["sources"])
    found = client.get("/v1/geospatial/data", params={"q": "resettlement"}).json()
    assert found["documents"] and all(d["url"].startswith("https://") for d in found["documents"])
    one = client.get("/v1/geospatial/data", params={"sourceId": "package_view"}).json()["sources"][0]
    assert one["fields"] and one["sample"]
    assert client.get("/v1/geospatial/data", params={"sourceId": "users"}).status_code == 404


def test_add_your_own_data(client):
    csv = "project,site,lat,lon\nP156634,Pump house,-3.9,39.6\nP999999,Other,1,37\n"
    r = client.post("/v1/geospatial/data", files={"file": ("sites.csv", csv)}, data={"title": "My sites"})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["status"] == "ready" and body["mapChanged"] is False and body["source"]["hasLocation"]
    assert body["recognised"]["projectIds"] == ["P156634"] and body["recognised"]["unresolved"] == ["P999999"]
    source = body["source"]["sourceId"]
    assert client.get("/v1/geospatial/data", params={"sourceId": source}).json()["sources"][0]["sample"][0]["site"] == "Pump house"
    reply = ask(client, "use this", sourceIds=[source])
    assert reply["mapChanges"] is None and reply["clarification"]
    note = client.post("/v1/geospatial/data", files={"file": ("note.txt", "Kenya water policy")}).json()
    assert note["status"] == "needs_clarification" and not note["source"]["hasLocation"]
    assert client.delete(f"/v1/geospatial/data/{source}").status_code == 200
    assert client.get("/v1/geospatial/data", params={"sourceId": source}).status_code == 404


@pytest.mark.parametrize("url", ["http://documents.worldbank.org/a.csv", "https://127.0.0.1/a.csv", "https://worldbank.org.example.com/a",
                                 "https://worldbank.org@10.0.0.1/a", "https://worldbank.org:8443/a.csv", "file:///etc/passwd"])
def test_links_outside_the_allowed_hosts_are_refused(client, url):
    r = client.post("/v1/geospatial/data", data={"url": url})
    assert r.status_code == 400 and "links must" in r.json()["error"]


def test_bad_files_are_refused(client):
    for name, body in (("a.exe", b"MZ"), ("a.pdf", b"not a pdf"), ("a.json", b"[1]"), ("a.csv", b""), ("a.csv", b"\xff\xfe\x00")):
        assert client.post("/v1/geospatial/data", files={"file": (name, body)}).status_code == 400, name
    assert client.post("/v1/geospatial/data", data={"title": "x"}).status_code == 400


def test_ask_filters_the_map(client):
    reply = ask(client, "Show works packages above 1 million in Garissa")
    fields = {c["field"]: c["value"] for c in reply["customFilters"][0]["conditions"]}
    assert fields == {"category": ["Works"], "valueUsd": 1_000_000, "place": ["Garissa District"]}
    same = get(client, subject="packages", rules=json.dumps(reply["mapChanges"]["rules"]))
    assert reply["summary"]["total"] == same["results"]["total"] > 0
    assert set(reply["summary"]["matchingIds"]) == {i["id"] for i in same["results"]["items"]}


def test_ask_answers_from_records(client):
    progress = ask(client, "What is the latest progress in Wajir?")
    assert "83%" in progress["answer"] and progress["documents"] and progress["mapChanges"]["view"] == "implementation"
    assert "90%" in ask(client, "what is the physical progress of the project")["answer"]
    assert "No public document" in ask(client, "physical progress in Lamu")["answer"]
    assert "disbursed" in ask(client, "How much has been disbursed?")["answer"]
    assert "2026-10-31" in ask(client, "When does the project close?")["answer"]
    assert "90%" in ask(client, "how is the project progressing overall")["answer"]
    assert "14700" in ask(client, "how many people got sanitation")["answer"]
    assert ask(client, "find ablution blocks")["summary"]["total"] > 0
    assert "8178 of 11900" in ask(client, "which targets were not met?")["answer"]


def test_ask_questions_do_not_change_the_map(client):
    reply = ask(client, "how many cancelled packages are there")
    assert reply["mapChanges"] is None and reply["summary"]["total"] > 0
    unclear = ask(client, "sing me a song")
    assert unclear["clarification"] and unclear["mapChanges"] is None
    assert ask(client, "colour packages by stage")["mapChanges"]["colourBy"] == "stage"
    assert ask(client, "clear all filters", map={"rules": []})["mapChanges"]["rules"] == []


def test_added_data_is_private(client, monkeypatch):
    from procintel.geospatial import sources
    mine = sources.add("ana", "t", b"a,b\n1,2\n", "a.csv")["source"]["sourceId"]
    assert sources.catalog("ben", mine) is None and not sources.remove("ben", mine) and sources.remove("ana", mine)


@pytest.mark.parametrize("name,body", [
    ("a.geojson", '{"type":"FeatureCollection","features":[1]}'),
    ("a.geojson", '{"type":"FeatureCollection","features":5}'),
    ("a.geojson", '{"type":"FeatureCollection","features":[{"geometry":{"type":"Point","coordinates":5}}]}'),
    ("a.geojson", '{"type":"FeatureCollection","features":[{"properties":[1]}]}'),
    ("a.json", "[" * 200_000 + "]" * 200_000),
    ("a.json", '[{"x": Infinity}]'),
    ("a.csv", "a,b\n1," + "x" * 200_000)])
def test_malformed_files_are_refused(client, name, body):
    assert client.post("/v1/geospatial/data", files={"file": (name, body)}).status_code == 400


@pytest.mark.parametrize("url", ["https://[", "https://worldbank.org:abc/x", "https://worldbank.org:99999/x"])
def test_malformed_links_are_refused(client, url):
    assert client.post("/v1/geospatial/data", data={"url": url}).status_code == 400


@pytest.mark.parametrize("rules", [
    5, [5], [{"conditions": 5}], [{"conditions": ["x"]}], [{"conditions": []}],
    [{"conditions": [{"field": [1], "op": "is", "value": "x"}]}],
    [{"conditions": [{"field": "valueUsd", "op": "at_least", "value": 10 ** 400}]}],
    [{"conditions": [{"field": "valueUsd", "op": "at_least", "value": [1]}]}]])
def test_malformed_rules_are_refused(client, rules):
    assert client.get("/v1/geospatial", params={"rules": json.dumps(rules)}).status_code == 400
    asked = client.post("/v1/geospatial/ask", json={"question": "show works packages", "map": {"rules": rules}})
    assert asked.status_code in (400, 422)


def test_numbers_must_be_finite(client):
    assert client.get("/v1/geospatial", params={"minValueUsd": "nan"}).status_code == 400


def test_team_emails_are_not_shown(client):
    r = client.get("/v1/geospatial/data", params={"sourceId": "project_team"})
    assert r.status_code == 200
    source = r.json()["sources"][0]
    assert source["sample"] and "email" not in {f["name"] for f in source["fields"]}
    assert "@" not in r.text


@pytest.mark.parametrize("reference,expected", [
    ("KE-NWWDA-229129-CW-RFB", ("KE", "NWWDA")), ("KE/WAJWASCO/12/CW", ("KE", "WAJWASCO")),
    ("MK-MOF-CW-NCB-001-22", ("MK", "MOF")), ("TZ-DAWASA-1-GO-RFQ", ("TZ", "DAWASA")),
    ("KE-229129-CW-RFB", None), ("MK-CW-NCB-001", None), ("CW-01-2020", None), ("", None), (None, None)])
def test_agency_is_read_for_any_country(reference, expected):
    assert plans.agency_of(reference) == expected


def test_agency_areas_come_from_the_table(client):
    links = [r for r in client.get(IMPL).json()["relationships"] if r["type"] == "agency_service_area"]
    assert links
