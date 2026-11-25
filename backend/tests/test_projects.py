"""The project catalogue (procintel.projects, GET /projects and /projects/{id}): every project is listed, also those
with no procurement packages; dates are UTC dates as the World Bank sent them; the filters and the paging add up."""
from __future__ import annotations

from datetime import date

import duckdb
import pytest

from procintel.api.routes import ROUTERS, projects as routes
from procintel.core import paths
from procintel.projects import catalog

TODAY = date(2026, 11, 20)
NO = {"active": 0, "finished": 0, "stale": 0, "replaced": 0}
P1_COUNTS = {"packages": {"active": 2, "finished": 1, "stale": 0, "replaced": 0}, "bidding": 1}


@pytest.fixture
def data(tmp_path, monkeypatch):
    """Four projects and two countries in a database of our own. P1 has packages, the rest none."""
    monkeypatch.setattr(paths, "DB_PATH", tmp_path / "procintel.duckdb")
    con = duckdb.connect(str(paths.DB_PATH))
    con.execute("""CREATE TABLE project (project_id VARCHAR, name VARCHAR, country_code VARCHAR, sector VARCHAR,
                   lending_instrument VARCHAR, commitment_usd DOUBLE, board_approval TIMESTAMPTZ,
                   closing_date TIMESTAMPTZ, status VARCHAR, implementing_agency VARCHAR)""")
    con.execute("""INSERT INTO project VALUES
        ('P1', 'Rural Roads', 'KE', 'Transport', 'Investment Project Financing', 50e6,
         '2024-10-15 00:00:00+00', '2030-09-30 00:00:00+00', 'Active', 'Roads Authority'),
        ('P2', 'Old Water Programme', 'SB', 'Water', 'Program-for-Results Financing', 9e6,
         '2020-01-01 00:00:00+00', '2025-09-28 00:00:00+00', 'Active', NULL),
        ('P3', 'Undated Project', 'KE', '', NULL, NULL, NULL, NULL, NULL, NULL),
        ('P4', 'Closes Today', 'ZZ', 'Energy', NULL, 1e6, '2023-05-05 00:00:00+00', '2026-11-20 00:00:00+00', 'Active', NULL)""")
    con.execute("CREATE TABLE country (country_code VARCHAR, name VARCHAR, region VARCHAR)")
    con.execute("INSERT INTO country VALUES ('KE', 'Republic of Kenya', 'Eastern and Southern Africa'), "
                "('SB', 'Solomon Islands', 'East Asia and Pacific')")
    con.execute("CREATE TABLE documents (doc_id VARCHAR, doc_type VARCHAR, title VARCHAR, doc_date TIMESTAMPTZ, pdf_url VARCHAR, txt_url VARCHAR)")
    con.execute("CREATE TABLE document_project (doc_id VARCHAR, project_id VARCHAR)")
    con.execute("""INSERT INTO documents VALUES
                   ('d1', 'Implementation Status and Results Report', 'ISR 1', '2025-03-01 00:00:00+00', 'https://docs.example/d1.pdf', NULL),
                   ('d2', 'Implementation Completion and Results Report', 'ICR', '2026-09-13 00:00:00+00', 'https://docs.example/d2.pdf', 'https://docs.example/d2.txt')""")
    con.execute("INSERT INTO document_project VALUES ('d1', 'P1'), ('d2', 'P1'), ('d2', 'P2')")
    con.close()
    monkeypatch.setattr(catalog, "procurement_by_project", lambda: {"P1": P1_COUNTS})
    monkeypatch.setattr(catalog.isr_ratings, "latest", lambda ids: {})


def listed(**kw):
    return catalog.list_projects(today=TODAY, **kw)


def test_every_project_is_listed_newest_approval_first(data):
    out = listed()
    assert out["total"] == 4
    assert [p["projectId"] for p in out["projects"]] == ["P1", "P4", "P2", "P3"]     # approvals 2024, 2023, 2020, none last


def test_a_project_shows_its_country_dates_and_package_counts(data):
    p1 = listed()["projects"][0]
    assert p1["country"] == {"code": "KE", "name": "Republic of Kenya", "region": "Eastern and Southern Africa"}
    assert (p1["approvedOn"], p1["closingDate"]) == ("2024-10-15", "2030-09-30")      # the UTC dates, whatever the machine's zone
    assert p1["packages"]["active"] == 2 and p1["tracked"] is True and p1["openToday"] is True


def test_missing_values_are_null_not_empty(data):
    p3 = next(p for p in listed()["projects"] if p["projectId"] == "P3")
    assert p3["sector"] is None and p3["approvedOn"] is None and p3["closingDate"] is None and p3["openToday"] is None
    assert p3["packages"] == NO and p3["tracked"] is False
    p4 = next(p for p in listed()["projects"] if p["projectId"] == "P4")
    assert p4["country"] == {"code": "ZZ", "name": None, "region": None}              # a code the country table lacks


def test_open_today_follows_the_closing_date_not_the_status_word(data):
    by_id = {p["projectId"]: p for p in listed()["projects"]}
    assert by_id["P2"]["status"] == "Active" and by_id["P2"]["openToday"] is False   # says Active, closed in 2025
    assert by_id["P4"]["openToday"] is True                                          # closing today still counts as open


def test_filters(data):
    ids = lambda **kw: [p["projectId"] for p in listed(**kw)["projects"]]            # noqa: E731
    assert ids(country="ke") == ["P1", "P3"]                                         # any case
    assert ids(q="water") == ["P2"] and ids(q="p4") == ["P4"]                        # name or id
    assert ids(active=True) == ["P1", "P4"]
    assert ids(active=False) == ["P2"]                                               # P3 has no date: in neither
    assert ids(tracked=True) == ["P1"] and ids(tracked=False) == ["P4", "P2", "P3"]
    assert ids(country="KE", active=True) == ["P1"]


def test_paging_reports_the_total_of_the_whole_filter(data):
    page = listed(limit=2, offset=1)
    assert (page["total"], page["limit"], page["offset"]) == (4, 2, 1)
    assert [p["projectId"] for p in page["projects"]] == ["P4", "P2"]


def test_a_project_without_packages_answers_with_zero_counts(data):
    p = catalog.get_project("P2", today=TODAY)
    assert p["procurement"] == {"packages": NO, "bidding": 0} and "packages" not in p     # counts are only under procurement
    assert [d["docId"] for d in p["documents"]] == ["d2"]
    assert "packageList" not in p


def test_one_project_has_its_facts_documents_and_agency(data):
    p = catalog.get_project("P1", today=TODAY)
    assert p["implementingAgency"] == "Roads Authority" and p["procurement"] == P1_COUNTS
    assert [(d["docId"], d["date"]) for d in p["documents"]] == [("d2", "2026-09-13"), ("d1", "2025-03-01")]   # newest first
    assert p["isr"] is None
    assert p["documents"][0]["pdfUrl"] == "https://docs.example/d2.pdf" and p["documents"][0]["textUrl"] == "https://docs.example/d2.txt"
    assert p["documents"][1]["textUrl"] is None                                       # a document with no text link says null
    assert p["projectUrl"].endswith("/project-detail/P1")


def test_include_packages_adds_them_and_counts_the_warnings(data, monkeypatch):
    pkgs = [{"packageId": "a", "warnings": ["slow"]}, {"packageId": "b", "warnings": []}]
    monkeypatch.setattr(catalog.views, "project", lambda pid: {"packageList": pkgs} if pid == "P1" else None)
    p1 = catalog.get_project("P1", include_packages=True, today=TODAY)
    assert p1["packageList"] == pkgs and p1["procurement"]["packagesWithWarnings"] == 1
    p2 = catalog.get_project("P2", include_packages=True, today=TODAY)               # no packages: an empty list, not an error
    assert p2["packageList"] == [] and p2["procurement"]["packagesWithWarnings"] == 0


def test_the_route_answers_404_for_an_unknown_project_and_the_planner_role_is_needed(data, monkeypatch):
    monkeypatch.setattr(routes.published, "project_documents", lambda *a, **k: None)
    assert routes.get_project("NOPE", []).status_code == 404
    assert routes.get_project("P1", [])["projectId"] == "P1"
    assert (routes.router, "planner") in ROUTERS


def test_the_api_documentation_describes_the_project_endpoints():
    from procintel.api.app import create_app
    spec = create_app().openapi()
    assert {"/v1/projects", "/v1/projects/{project_id}"} <= set(spec["paths"])
    detail = spec["components"]["schemas"]["ProjectDetail"]["properties"]
    assert {"projectId", "country", "approvedOn", "closingDate", "openToday", "procurement", "documents"} <= set(detail)
    assert "packages" not in detail                                                  # the counts are under procurement
    assert detail["closingDate"]["description"]


def test_the_project_answer_carries_every_published_document_so_no_second_call_is_needed(data, monkeypatch):
    listed = [{"docId": "w1", "type": "Procurement Plan", "title": "Plan", "date": "2026-09-22", "pdfUrl": "https://wb/p.pdf", "textUrl": None, "pageUrl": "https://wb/p", "held": False},
              {"docId": "d2", "type": "Implementation Completion and Results Report", "title": "ICR", "date": "2026-09-13", "pdfUrl": "https://docs.example/d2.pdf",
               "textUrl": "https://docs.example/d2.txt", "pageUrl": "https://wb/d2", "held": True}]
    asked = {}
    monkeypatch.setattr(routes.published, "project_documents", lambda pid, t, limit, offset: asked.update(args=(pid, t, limit, offset)) or {
        "total": 2, "byType": {"Procurement Plan": 1, "Implementation Completion and Results Report": 1}, "complete": True, "documents": listed})
    out = routes.get_project("P1", [])
    assert [d["docId"] for d in out["documents"]] == ["w1", "d2"] and out["documentCount"] == 2 and out["documentsComplete"] is True
    assert out["documentsByType"]["Procurement Plan"] == 1 and asked["args"] == ("P1", None, routes.published.MAX_DOCUMENTS, 0)
    assert out["procurement"] and out["projectId"] == "P1"                      # the rest of the project is unchanged
    from procintel.api.app import create_app
    detail = create_app().openapi()["components"]["schemas"]["ProjectDetail"]["properties"]
    assert {"documents", "documentCount", "documentsByType", "documentsComplete"} <= set(detail)
