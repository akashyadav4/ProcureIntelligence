import pytest

from procintel.api import config
from procintel.core import db, scope, visibility
from procintel.ingestion import ingest


def test_project_ids_are_read_from_commas_semicolons_and_spaces_in_upper_case_once_each():
    assert scope.parse(" p133195, P160911;p133195  P000001 ") == ["P133195", "P160911", "P000001"]
    assert scope.parse(None) == [] and scope.parse("") == [] and scope.parse(" , ") == []


def test_a_project_id_is_the_letter_p_and_six_digits():
    scope.check("P133195, p160911")
    scope.check("")
    scope.check(None)
    with pytest.raises(ValueError, match="X1234"):
        scope.check("P133195, X1234")
    with pytest.raises(ValueError, match="P13319"):
        scope.check("P13319")      # five digits


def test_without_a_limit_every_report_belongs_and_with_one_only_the_chosen_projects_do(monkeypatch):
    monkeypatch.delenv(scope.ENV, raising=False)
    assert scope.projects() == [] and scope.covers("P999999") and scope.covers(None)
    monkeypatch.setenv(scope.ENV, "P133195")
    assert scope.covers("P133195") and scope.covers("P000001,P133195")       # a report can name several projects
    assert not scope.covers("P000001") and not scope.covers(None)


def test_the_setting_is_in_background_work_refuses_a_bad_id_and_sets_the_environment(monkeypatch):
    monkeypatch.delenv(scope.ENV, raising=False)
    setting = next(s for s in config._settings() if s.key == "only_projects")
    assert setting.group == "Background work" and setting.get() == ""
    with pytest.raises(ValueError):
        setting.guard("P1")
    setting.guard("P133195,P160911")
    setting.set("P133195,P160911")
    assert setting.get() == "P133195,P160911" and scope.projects() == ["P133195", "P160911"]
    setting.set("")
    assert scope.projects() == []


def test_a_chosen_project_keeps_all_its_notices_and_any_other_project_the_usual_cap(monkeypatch):
    monkeypatch.delenv(scope.ENV, raising=False)
    assert scope.notice_cap("P124639") == scope.NOTICES_PER_PROJECT == 300
    monkeypatch.setenv(scope.ENV, "P124639,P167817")
    assert scope.notice_cap("P124639") == scope.notice_cap("P167817") == scope.NOTICES_PER_CHOSEN
    assert scope.notice_cap("P000001") == 300


def test_dev_mode_limits_what_is_downloaded_and_removes_nothing(monkeypatch):
    monkeypatch.delenv(scope.ENV, raising=False)
    monkeypatch.setenv(visibility.PROJECTS_ENV, "P167817,P124639")
    monkeypatch.delenv(visibility.MODE_ENV, raising=False)
    assert scope.projects() == []                                  # a list without dev mode on limits nothing
    monkeypatch.setenv(visibility.MODE_ENV, "on")
    assert scope.projects() == ["P124639", "P167817"]
    assert scope.notice_cap("P124639") == scope.NOTICES_PER_CHOSEN
    assert scope.covers("P000001")                                 # a report already loaded stays
    monkeypatch.setenv(visibility.PROJECTS_ENV, "P124639,P167817,P133195")
    assert scope.projects() == ["P124639", "P133195", "P167817"]   # an added project is in the next listing


def test_only_these_projects_wins_over_dev_mode(monkeypatch):
    monkeypatch.setenv(visibility.MODE_ENV, "on")
    monkeypatch.setenv(visibility.PROJECTS_ENV, "P124639")
    monkeypatch.setenv(scope.ENV, "P133195")
    assert scope.projects() == ["P133195"] and not scope.covers("P124639")


def test_a_dev_mode_build_fetches_its_projects_and_keeps_the_reports_already_loaded(monkeypatch, tmp_path):
    """The build itself, against a stand-in for the World Bank."""
    class Bank:
        def __init__(self, **_):
            pass

        def iter_documents(self, n, docty_exact=None, projectid=None):
            assert projectid, "a limited build must not list the reports of all projects"
            yield {"id": f"doc-{projectid}", "projectid": projectid, "txturl": "u", "docdt": "2024-01-01"}

        def projects(self, rows=1, id=None):
            return 1, [{"id": id, "project_name": id}]

        def iter_notices(self, cap, project_id=None):
            return iter(())

        def document_text(self, url):
            return "text"

    path = tmp_path / "data.duckdb"
    monkeypatch.setattr(ingest, "WBClient", Bank)
    monkeypatch.setattr(ingest, "DB_PATH", path)
    monkeypatch.delenv(scope.ENV, raising=False)
    monkeypatch.setenv(visibility.MODE_ENV, "on")

    def loaded(dev_projects):
        monkeypatch.setenv(visibility.PROJECTS_ENV, dev_projects)
        ingest.run(5, fresh=True, keep_existing=True)
        con = db.connect(path, read_only=True)
        try:
            return sorted(p for (p,) in con.execute("SELECT project_id FROM documents").fetchall())
        finally:
            con.close()

    assert loaded("P124639") == ["P124639"]                        # a new install: only the dev mode project
    assert loaded("P124639,P167817") == ["P124639", "P167817"]     # added later: fetched by the next build
    assert loaded("P167817") == ["P124639", "P167817"]             # taken off the list: its report is not removed


def test_a_chosen_project_with_no_completion_report_is_still_loaded(monkeypatch, tmp_path):
    class Bank:
        def __init__(self, **_):
            pass

        def iter_documents(self, n, docty_exact=None, projectid=None):
            return iter(())

        def projects(self, rows=1, id=None):
            return 1, [{"id": id, "project_name": "Ongoing"}]

        def iter_notices(self, cap, project_id=None):
            return iter(())

    path = tmp_path / "data.duckdb"
    monkeypatch.setattr(ingest, "WBClient", Bank)
    monkeypatch.setattr(ingest, "DB_PATH", path)
    monkeypatch.setenv(scope.ENV, "P000002")
    ingest.run(5, fresh=True, keep_existing=True)
    con = db.connect(path, read_only=True)
    try:
        assert con.execute("SELECT project_id FROM projects").fetchall() == [("P000002",)]
        assert con.execute("SELECT count(*) FROM documents WHERE string_split(project_id, ',') IS NULL").fetchone() == (0,)
        assert con.execute("SELECT count(*) FROM notices").fetchone() == (0,)
    finally:
        con.close()
