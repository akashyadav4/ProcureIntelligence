"""Dev mode (procintel.core.visibility): a limited role sees only the chosen projects, by one rule in db.connect."""
import duckdb
import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from procintel.api import config, security
from procintel.core import db, visibility

A, B, C = "P111111", "P222222", "P333333"


@pytest.fixture
def path(tmp_path):
    """Three projects in two countries, each with a document, passages, a notice, a package and an award."""
    p = tmp_path / "main.duckdb"
    con = duckdb.connect(str(p))
    con.execute("CREATE TABLE projects (project_id VARCHAR, country_code VARCHAR)")
    con.execute(f"INSERT INTO projects VALUES ('{A}', 'IN'), ('{B}', 'KE'), ('{C}', 'KE')")
    con.execute("CREATE TABLE documents (doc_id VARCHAR, project_id VARCHAR, doc_type VARCHAR)")
    con.execute(f"INSERT INTO documents VALUES ('d1', '{A}', 'ICR'), ('d2', '{B}', 'ICR'), ('d3', '{C}', 'ISR')")
    con.execute("CREATE TABLE chunk (chunk_id VARCHAR, doc_id VARCHAR)")
    con.execute("INSERT INTO chunk VALUES ('c1', 'd1'), ('c2', 'd1'), ('c3', 'd2'), ('c4', 'd3')")
    con.execute("CREATE TABLE chunk_vec (chunk_id VARCHAR, vec FLOAT[])")
    con.execute("INSERT INTO chunk_vec VALUES ('c1', [1.0]), ('c2', [1.0]), ('c3', [1.0]), ('c4', [1.0])")
    con.execute("CREATE TABLE notices (notice_id VARCHAR, project_id VARCHAR)")
    con.execute(f"INSERT INTO notices VALUES ('n1', '{A}'), ('n2', '{A}'), ('n3', '{B}'), ('n4', '{C}')")
    con.execute("CREATE TABLE package (package_id VARCHAR, project_id VARCHAR)")
    con.execute(f"INSERT INTO package VALUES ('k1', '{A}'), ('k2', '{B}')")
    con.execute("CREATE TABLE award_supplier (package_id VARCHAR, supplier_id VARCHAR)")
    con.execute("INSERT INTO award_supplier VALUES ('k1', 's1'), ('k2', 's2')")
    con.execute("CREATE TABLE country (country_code VARCHAR)")
    con.execute("INSERT INTO country VALUES ('IN'), ('KE'), ('BR')")
    con.execute("CREATE TABLE wgi (country_code VARCHAR, v DOUBLE)")
    con.execute("INSERT INTO wgi VALUES ('IN', 1), ('KE', 2), ('BR', 3)")
    con.execute("CREATE TABLE fx (rate DOUBLE)")
    con.execute("INSERT INTO fx VALUES (1), (2)")
    con.close()
    return p


def count(path, table, scope=None):
    with visibility.use(scope):
        con = db.connect(path, read_only=True)
        try:
            return con.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
        finally:
            con.close()


def test_no_scope_sees_everything(path):
    assert [count(path, t) for t in ("projects", "documents", "chunk", "notices", "country")] == [3, 3, 4, 4, 3]


def test_a_scope_keeps_only_the_chosen_projects_in_every_table_that_belongs_to_one(path):
    one = frozenset({A})
    assert count(path, "projects", one) == 1
    assert count(path, "documents", one) == 1
    assert count(path, "notices", one) == 2
    assert count(path, "package", one) == 1
    # reached through the document, the passage and the package
    assert count(path, "chunk", one) == 2 and count(path, "chunk_vec", one) == 2
    assert count(path, "award_supplier", one) == 1


def test_a_scope_of_two_projects(path):
    both = frozenset({A, B})
    assert (count(path, "documents", both), count(path, "chunk", both), count(path, "notices", both)) == (2, 3, 3)


def test_countries_follow_the_projects_and_tables_without_project_data_stay_whole(path):
    one = frozenset({A})
    assert count(path, "country", one) == 1 and count(path, "wgi", one) == 1      # IN only
    assert count(path, "fx", one) == 2


def test_joins_and_qualified_names_see_the_same_rows(path):
    with visibility.use(frozenset({B})):
        con = db.connect(path, read_only=True)
        try:
            assert con.execute("SELECT count(*) FROM chunk c JOIN documents d USING (doc_id)").fetchone()[0] == 1
            assert con.execute("SELECT count(*) FROM main.documents").fetchone()[0] == 1
            assert con.execute("SELECT count(DISTINCT project_id) FROM notices").fetchone()[0] == 1
        finally:
            con.close()


def test_the_stored_data_is_not_changed_and_a_later_connection_without_a_scope_sees_it_all(path):
    count(path, "documents", frozenset({A}))
    assert count(path, "documents") == 3


def test_a_project_without_data_gives_an_empty_view_not_everything(path):
    assert count(path, "documents", frozenset({"P999999"})) == 0


def test_a_database_without_project_tables_is_left_alone(tmp_path):
    p = tmp_path / "other.duckdb"
    con = duckdb.connect(str(p))
    con.execute("CREATE TABLE jobs (id INT)")
    con.close()
    assert count(p, "jobs", frozenset({A})) == 0


def test_ids_are_checked_before_they_are_written_into_a_view():
    assert visibility.check_projects("p124639, P167817;P124639") == ["P124639", "P167817"]
    for bad in ("P12", "x'; DROP TABLE documents; --", "124639"):
        with pytest.raises(ValueError):
            visibility.check_projects(bad)
    with pytest.raises(ValueError):
        visibility.check_roles("planner, owner")


def test_the_policy_reads_the_settings(monkeypatch):
    assert visibility.limit_for("planner") is None and not visibility.enabled()
    monkeypatch.setenv("PROCINTEL_SCOPE_MODE", "on")
    assert visibility.limit_for("planner") is None            # on, but no project: not applied
    assert "no project is chosen" in visibility.status()
    monkeypatch.setenv("PROCINTEL_SCOPE_PROJECTS", f"{A},{B}")
    assert visibility.limit_for("planner") == {A, B}
    assert visibility.limit_for("admin") is None               # an admin is limited only when listed
    monkeypatch.setenv("PROCINTEL_SCOPE_ROLES", "planner,admin")
    assert visibility.limit_for("admin") == {A, B}
    monkeypatch.setenv("PROCINTEL_SCOPE_MODE", "off")
    assert visibility.limit_for("planner") is None


def test_the_settings_page_lists_and_validates_the_scope(monkeypatch):
    for k in ("PROCINTEL_SCOPE_MODE", "PROCINTEL_SCOPE_PROJECTS", "PROCINTEL_SCOPE_ROLES"):
        monkeypatch.delenv(k, raising=False)
    keys = {s["key"]: s for s in config.listing() if s["group"] == "Data scope"}
    assert set(keys) == {"scope_mode", "scope_projects", "scope_roles", "scope_status"}
    assert keys["scope_status"]["editable"] is False
    assert config.update({"scope_projects": "nonsense"}).get("scope_projects")
    assert config.update({"scope_mode": "maybe"}).get("scope_mode")
    assert config.update({"scope_mode": "on", "scope_projects": "p124639 P167817", "scope_roles": "planner"}) == {}
    try:
        assert visibility.limit_for("planner") == {"P124639", "P167817"}
    finally:
        config.update({"scope_mode": "off", "scope_projects": "", "scope_roles": "planner"})


def test_a_request_is_limited_by_the_role_of_its_caller(path, monkeypatch):
    """The role check binds the scope for the request: the endpoint reads through db.connect and sees only the chosen projects."""
    api = FastAPI()

    @api.get("/documents")
    def documents(_=Depends(security.require("planner"))):
        con = db.connect(path, read_only=True)
        try:
            return sorted(r[0] for r in con.execute("SELECT doc_id FROM documents").fetchall())
        finally:
            con.close()

    @api.get("/open")
    def open_one():
        return visibility.active() is None

    monkeypatch.setenv("PROCINTEL_AUTH", "off")            # no sign-in: every caller is an admin
    client = TestClient(api)
    assert client.get("/documents").json() == ["d1", "d2", "d3"]
    monkeypatch.setenv("PROCINTEL_SCOPE_MODE", "on")
    monkeypatch.setenv("PROCINTEL_SCOPE_PROJECTS", A)
    assert client.get("/documents").json() == ["d1", "d2", "d3"]     # an admin is not limited by default
    monkeypatch.setenv("PROCINTEL_SCOPE_ROLES", "admin")
    assert client.get("/documents").json() == ["d1"]
    assert client.get("/open").json() is True                        # nothing leaks into a request that has no role check
    monkeypatch.setenv("PROCINTEL_SCOPE_MODE", "off")
    assert client.get("/documents").json() == ["d1", "d2", "d3"]
