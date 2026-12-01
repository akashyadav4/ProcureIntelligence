"""The package endpoints (procintel.packages, GET /packages/{id} and /packages/{id}/risks-and-lessons): the package with its
documents and links, comparable packages each with the reasons, and risks and lessons that carry their sources. The package id
holds a slash, so the routes take the rest of the path."""
from __future__ import annotations

import duckdb
import pytest

from procintel.api.routes import ROUTERS, packages as routes
from procintel.core import paths
from procintel.monitoring import views
from procintel.packages import catalog, lessons

PID = "P1/KE-A-1-CW-RFB"
BASE = {"packageId": PID, "projectId": "P1", "projectName": "Rural Roads", "description": "Rehabilitation of rural roads",
        "procGroup": "CW", "methodCode": "RFB", "status": "active", "phase": "bidding", "reason": "no award yet", "ageDays": 40,
        "tenderStart": "2026-10-01", "awardDate": None, "lastNotice": "2026-10-01", "contractEnd": None, "closingDate": "2030-09-30",
        "forecast": None, "warnings": [], "notices": [], "isr": None}


@pytest.fixture
def data(tmp_path, monkeypatch):
    """One project in Kenya with three packages of the same kind, and one project elsewhere with a fourth."""
    monkeypatch.setattr(paths, "DB_PATH", tmp_path / "procintel.duckdb")
    con = duckdb.connect(str(paths.DB_PATH))
    con.execute("CREATE TABLE project (project_id VARCHAR, name VARCHAR, country_code VARCHAR, sector VARCHAR)")
    con.execute("INSERT INTO project VALUES ('P1', 'Rural Roads', 'KE', 'Transport'), ('P2', 'Other Roads', 'TZ', 'Transport')")
    con.execute("CREATE TABLE country (country_code VARCHAR, name VARCHAR, region VARCHAR)")
    con.execute("INSERT INTO country VALUES ('KE', 'Republic of Kenya', 'Eastern and Southern Africa'), ('TZ', 'Tanzania', 'Eastern and Southern Africa')")
    con.execute("""CREATE TABLE package (package_id VARCHAR, project_id VARCHAR, proc_group VARCHAR, method_code VARCHAR,
                   description VARCHAR, tender_start TIMESTAMP, award_date TIMESTAMP, price_amount DOUBLE, price_currency VARCHAR,
                   tender_to_award_days INTEGER, rebid_evidence VARCHAR)""")
    con.execute("""INSERT INTO package VALUES
        ('P1/KE-A-1-CW-RFB', 'P1', 'CW', 'RFB', 'Rehabilitation of rural roads', '2026-10-01', NULL, 5e6, 'USD', NULL, NULL),
        ('P1/KE-B-2-CW-RFB', 'P1', 'CW', 'RFB', 'Culvert works', '2024-03-01', '2024-08-01', 4e6, 'USD', 153, NULL),
        ('P2/TZ-C-3-CW-RFB', 'P2', 'CW', 'RFB', 'Bridge works', '2023-01-01', '2023-07-01', 40e6, 'USD', 181, 'x'),
        ('P2/TZ-D-4-CW-NCB', 'P2', 'CW', 'NCB', 'Road marking', '2023-01-01', '2023-06-01', 1e6, 'USD', 151, NULL),
        ('P2/TZ-E-5-GO-RFB', 'P2', 'GO', 'RFB', 'Vehicles', '2023-01-01', '2023-05-01', 1e6, 'USD', 120, NULL)""")
    con.execute("CREATE TABLE documents (doc_id VARCHAR, doc_type VARCHAR, title VARCHAR, doc_date TIMESTAMPTZ, pdf_url VARCHAR, txt_url VARCHAR)")
    con.execute("CREATE TABLE document_project (doc_id VARCHAR, project_id VARCHAR)")
    con.execute("INSERT INTO documents VALUES ('d1', 'ISR', 'ISR 1', '2025-03-01 00:00:00+00', 'https://docs.example/d1.pdf', NULL)")
    con.execute("INSERT INTO document_project VALUES ('d1', 'P1')")
    con.close()
    monkeypatch.setattr(views, "package", lambda pid: dict(BASE) if pid == PID else None)


def test_a_package_has_its_place_value_documents_and_links(data):
    p = catalog.get_package(PID)
    assert p["country"] == {"code": "KE", "name": "Republic of Kenya", "region": "Eastern and Southern Africa"}
    assert p["valueUsd"] == 5_000_000
    assert [(d["docId"], d["pdfUrl"], d["textUrl"]) for d in p["documents"]] == [("d1", "https://docs.example/d1.pdf", None)]
    assert p["projectUrl"].endswith("/project-detail/P1")
    assert catalog.get_package("nope") is None


def test_comparables_are_the_same_kind_of_purchase_never_itself_each_with_reasons(data):
    comps = catalog.get_package(PID, similar=None)["comparables"]
    assert [c["packageId"] for c in comps] == ["P1/KE-B-2-CW-RFB", "P2/TZ-C-3-CW-RFB"]    # same group and method; not itself, not NCB, not goods
    first, second = comps
    assert first["reasons"] == ["same country", "same procurement method", "same kind of purchase", "similar value"]   # 4m against 5m
    assert "same country" not in second["reasons"] and "similar value" not in second["reasons"]                     # 40m against 5m
    assert first["reason"].startswith("Comparable: same country") and first["tenderToAwardDays"] == 153 and second["rebid"] is True


def test_comparables_use_the_semantic_search_when_it_is_there_and_say_so(data):
    class Similar:
        def available(self): return True
        def search(self, description, group, k):
            return [{"packageId": PID, "projectId": "P1", "projectName": "", "countryCode": "KE", "method": "RFB", "description": "",
                     "tenderToAwardDays": None, "valueUsd": None, "rebid": False},
                    {"packageId": "P2/TZ-C-3-CW-RFB", "projectId": "P2", "projectName": "Other Roads", "countryCode": "TZ", "method": "RFB",
                     "description": "Bridge works", "tenderToAwardDays": 181, "valueUsd": 40_000_000, "rebid": True}]
    comps = catalog.get_package(PID, similar=Similar(), k=5)["comparables"]
    assert [c["packageId"] for c in comps] == ["P2/TZ-C-3-CW-RFB"]                  # itself is dropped
    assert "similar description" in comps[0]["reasons"]


def test_risks_and_lessons_carry_their_sources(data):
    seen = {}

    def assess(body):
        seen.update(body)
        return {"risks": [{"id": "long-cycle", "label": "Award takes longer than 6 months", "level": "high", "basis": "statistic",
                           "detail": "35% took more than 180 days", "stage": "bidding",
                           "evidence": [{"kind": "package", "ref": "P9/X", "label": "A package", "detail": "310 days", "url": "https://x"}]},
                          {"id": "spread", "label": "Wide spread", "level": "low", "basis": "statistic", "detail": "d", "evidence": []}],
                "precedents": [{"citation": {"id": "d:1", "docId": "d", "docType": "ICR", "title": "T", "section": "S", "quote": "Bids were late.",
                                             "url": None, "projectId": "P9", "projectName": "N", "countryCode": "KE"},
                                "relevance": 1.0, "matchedOn": ["same country"], "stage": None}],
                "meta": {"caveats": ["statistics over past packages"]}}
    out = lessons.risks_and_lessons(PID, assess)
    assert (seen["countryCode"], seen["procGroup"], seen["methodCode"], seen["projectId"], seen["estimatedValueUsd"]) == ("KE", "CW", "RFB", "P1", 5_000_000)
    assert seen["withPrecedents"] is True
    assert [(r["id"], r["cited"], len(r["sources"])) for r in out["risks"]] == [("long-cycle", True, 1), ("spread", False, 0)]
    assert out["lessons"][0]["text"] == "Bids were late." and out["lessons"][0]["why"] == ["same country"]
    assert out["caveats"] == ["statistics over past packages"] and lessons.risks_and_lessons("nope", assess) is None


def test_a_package_that_cannot_be_assessed_says_why(data, monkeypatch):
    monkeypatch.setattr(views, "package", lambda pid: dict(BASE, methodCode=None))
    with pytest.raises(ValueError, match="no country or no procurement method"):
        lessons.risks_and_lessons(PID, lambda b: {})
    assert routes.get_risks_lessons(PID).status_code == 409


def test_the_routes_take_a_package_id_with_a_slash_and_the_planner_role():
    by_path = {r.path: r for r in routes.router.routes}
    long_route, short_route = by_path["/packages/{package_id:path}/risks-and-lessons"], by_path["/packages/{package_id:path}"]
    order = [r.path for r in routes.router.routes if r.methods == {"GET"}]
    assert order.index(long_route.path) < order.index(short_route.path)                # the longer path is declared first
    assert long_route.path == "/packages/{package_id:path}/risks-and-lessons" and short_route.path == "/packages/{package_id:path}"
    m = long_route.path_regex.match("/packages/P181295/SB-HCC-458890-CS-CDS/risks-and-lessons")
    assert m and m.group("package_id") == "P181295/SB-HCC-458890-CS-CDS"            # the slash stays in the id
    assert not long_route.path_regex.match("/packages/P181295/SB-HCC-458890-CS-CDS")
    assert short_route.path_regex.match("/packages/P181295/SB-HCC-458890-CS-CDS").group("package_id") == "P181295/SB-HCC-458890-CS-CDS"
    assert (routes.router, "planner") in ROUTERS


def test_an_unknown_package_answers_404(data, monkeypatch):
    monkeypatch.setattr(routes, "state", lambda: type("S", (), {"similar": None})())         # the shared state is built from the real data
    assert routes.get_package("nope").status_code == 404
    assert routes.get_risks_lessons("nope").status_code == 404
