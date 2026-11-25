"""All the documents the World Bank lists for a project (procintel.projects.published, GET /projects/{id}/documents)."""
from __future__ import annotations

import duckdb
import pytest
import requests
from fastapi.testclient import TestClient

from procintel.api.app import create_app
from procintel.core import paths
from procintel.projects import published


def wds(rows, total=None):
    """A World Bank documents answer: a facets entry (which must be skipped) and one entry per document."""
    docs = {"facets": {}}
    docs.update({f"D{r['id']}": r for r in rows})
    return {"rows": len(rows), "total": total if total is not None else len(rows), "documents": docs}


def doc(i, docty, date, pid="P1"):
    return {"id": str(i), "docty": docty, "docdt": f"{date}T05:00:00Z", "display_title": f"Title {i}", "projectid": pid,
            "pdfurl": f"https://docs.example/{i}.pdf", "txturl": f"https://docs.example/{i}.txt", "url": f"https://docs.example/{i}"}


class FakeResponse:
    def __init__(self, body):
        self.body = body

    def raise_for_status(self):
        pass

    def json(self):
        return self.body


@pytest.fixture
def data(tmp_path, monkeypatch):
    monkeypatch.setattr(paths, "DB_PATH", tmp_path / "procintel.duckdb")
    con = duckdb.connect(str(paths.DB_PATH))
    con.execute("CREATE TABLE project (project_id VARCHAR, name VARCHAR)")
    con.execute("INSERT INTO project VALUES ('P1', 'Rural Roads'), ('P2', 'Water')")
    con.execute("CREATE TABLE documents (doc_id VARCHAR, doc_type VARCHAR, title VARCHAR, doc_date TIMESTAMPTZ, pdf_url VARCHAR, txt_url VARCHAR)")
    con.execute("CREATE TABLE document_project (doc_id VARCHAR, project_id VARCHAR)")
    con.execute("""INSERT INTO documents VALUES
        ('2', 'Implementation Status and Results Report', 'ISR', '2025-03-01 00:00:00+00', 'https://docs.example/2.pdf', NULL),
        ('99', 'Project media', 'Photo', '2024-01-01 00:00:00+00', NULL, NULL)""")
    con.execute("INSERT INTO document_project VALUES ('2', 'P1'), ('99', 'P1')")
    con.close()


def serve(monkeypatch, pages):
    """requests.get answers the given World Bank pages in turn and records the calls."""
    calls = []
    def fake(url, params=None, headers=None, timeout=None):
        calls.append(params)
        return FakeResponse(pages[min(len(calls), len(pages)) - 1])
    monkeypatch.setattr(published.requests, "get", fake)
    return calls


def test_every_listed_document_is_returned_newest_first_and_marks_the_ones_we_hold(data, monkeypatch):
    serve(monkeypatch, [wds([doc(1, "Procurement Plan", "2026-01-10"), doc(2, "Implementation Status and Results Report", "2025-03-01"),
                             doc(3, "Procurement Plan", "2026-06-02")])])
    out = published.project_documents("P1")
    assert [d["docId"] for d in out["documents"][:3]] == ["3", "1", "2"]
    assert out["complete"] is True and out["source"] == "World Bank documents API"
    by_id = {d["docId"]: d for d in out["documents"]}
    assert by_id["2"]["held"] is True and by_id["1"]["held"] is False
    assert by_id["1"]["pdfUrl"] == "https://docs.example/1.pdf" and by_id["1"]["pageUrl"] == "https://docs.example/1" and by_id["1"]["date"] == "2026-01-10"
    assert "99" in by_id and by_id["99"]["held"] is True and by_id["99"]["pageUrl"] is None      # ours, not listed by the World Bank: kept
    assert out["total"] == 4 and out["heldCount"] == 2
    assert out["byType"]["Procurement Plan"] == 2 and list(out["byType"])[0] == "Procurement Plan"      # most common first


def test_the_type_filter_and_paging(data, monkeypatch):
    serve(monkeypatch, [wds([doc(i, "Procurement Plan" if i % 2 else "Agreement", f"2026-01-{i:02d}") for i in range(1, 11)])])
    plans = published.project_documents("P1", doc_type="procurement PLAN")
    assert plans["total"] == 5 and all(d["type"] == "Procurement Plan" for d in plans["documents"])
    assert sum(plans["byType"].values()) == 11                                   # the counts ignore the filter (10 listed, 1 of ours also listed, 1 only ours)
    page = published.project_documents("P1", limit=3, offset=2)
    assert (page["total"], len(page["documents"]), page["limit"], page["offset"]) == (11, 3, 3, 2)


def test_a_long_list_is_read_in_pages(data, monkeypatch):
    first = wds([doc(i, "Agreement", "2026-01-01") for i in range(1, 101)], total=130)
    second = wds([doc(i, "Agreement", "2026-01-01") for i in range(101, 131)], total=130)
    calls = serve(monkeypatch, [first, second])
    out = published.project_documents("P1", limit=500)
    assert out["total"] == 130 and [c["os"] for c in calls] == [0, 100]


def test_the_list_is_kept_between_calls_and_can_be_switched_off(data, monkeypatch):
    calls = serve(monkeypatch, [wds([doc(1, "Agreement", "2026-01-01")])])
    published.project_documents("P1"); published.project_documents("P1")
    assert len(calls) == 1
    monkeypatch.setenv("PROCINTEL_PUBLISHED_DOCS_SECONDS", "0")
    published.clear()
    published.project_documents("P1"); published.project_documents("P1")
    assert len(calls) == 3


def test_when_the_world_bank_cannot_be_read_we_answer_with_what_we_hold(data, monkeypatch):
    def down(*a, **k):
        raise requests.ConnectionError("no route")
    monkeypatch.setattr(published.requests, "get", down)
    out = published.project_documents("P1")
    assert out["complete"] is False and "not reachable" in out["source"]
    assert {d["docId"] for d in out["documents"]} == {"2", "99"} and all(d["held"] for d in out["documents"])
    monkeypatch.setattr(published.requests, "get", lambda *a, **k: FakeResponse(ValueError))   # a bad body is the same: not an error page
    monkeypatch.setattr(FakeResponse, "json", lambda self: (_ for _ in ()).throw(ValueError("bad json")))
    assert published.project_documents("P1")["complete"] is False


def test_a_failed_read_is_not_kept(data, monkeypatch):
    def down(*a, **k):
        raise requests.Timeout()
    monkeypatch.setattr(published.requests, "get", down)
    assert published.project_documents("P1")["complete"] is False
    serve(monkeypatch, [wds([doc(1, "Agreement", "2026-01-01")])])
    assert published.project_documents("P1")["complete"] is True                  # the next call asks again


def test_an_unknown_project_is_none_without_calling_the_world_bank(data, monkeypatch):
    calls = serve(monkeypatch, [wds([])])
    assert published.project_documents("NOPE") is None and calls == []


def test_the_route(data, monkeypatch):
    monkeypatch.setenv("PROCINTEL_AUTH", "off")
    serve(monkeypatch, [wds([doc(1, "Procurement Plan", "2026-01-10")])])
    c = TestClient(create_app())
    r = c.get("/v1/projects/P1/documents", params={"type": "Procurement Plan"})
    assert r.status_code == 200 and r.json()["total"] == 1 and r.json()["documents"][0]["docId"] == "1"
    assert c.get("/v1/projects/NOPE/documents").status_code == 404
    assert c.get("/v1/projects/P1/documents", params={"limit": 0}).status_code == 400
