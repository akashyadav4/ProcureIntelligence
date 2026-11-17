"""The serving-contract checker (procintel.datasource.contract) on a scratch database and a scratch contract."""
import duckdb
import pytest

from procintel.datasource import contract
from procintel.datasource.local import LocalSource

CONTRACT = """
tables:
  project:
    description: one project
    built_by: test
    key: [project_id]
    min_rows: 1
    columns:
      project_id: VARCHAR
      country:    varchar
  notice:
    description: one notice
    built_by: test
    key: [notice_id]
    columns:
      notice_id: VARCHAR
    known_issues:
      - check: key_unique
        note: stored twice
"""


@pytest.fixture
def setup(tmp_path):
    root = tmp_path / "contracts"
    (root / "v0").mkdir(parents=True)
    (root / "v0" / "core.yaml").write_text(CONTRACT)
    db = tmp_path / "scratch.duckdb"
    con = duckdb.connect(str(db))
    con.execute("CREATE TABLE project AS SELECT * FROM (VALUES ('P1', 'KE'), ('P2', 'NP')) t(project_id, country)")
    con.execute("CREATE TABLE notice AS SELECT * FROM (VALUES ('N1'), ('N1')) t(notice_id)")
    con.close()
    return root, db


def run(root, db, sql=None):
    if sql:
        con = duckdb.connect(str(db))
        con.execute(sql)
        con.close()
    s = LocalSource(db)
    try:
        return contract.check(s, "v0", root)
    finally:
        s.close()


def status(report, table, check):
    return next(r for r in report.results if r.table == table and r.check == check)


def test_matching_data_passes_and_a_listed_issue_is_known_not_passed(setup):
    r = run(*setup)
    assert r.ok
    assert status(r, "project", "columns").status == "pass"
    assert status(r, "notice", "key_unique").status == "known"
    assert r.counts()["fail"] == 0


def test_missing_table_fails(setup):
    r = run(*setup, "DROP TABLE project")
    assert not r.ok and status(r, "project", "present").status == "fail"


def test_missing_column_fails(setup):
    r = run(*setup, "ALTER TABLE project DROP COLUMN country")
    assert status(r, "project", "columns").status == "fail"
    assert "missing country" in status(r, "project", "columns").detail


def test_changed_type_fails(setup):
    r = run(*setup, "ALTER TABLE project ALTER country TYPE INTEGER USING 1")
    assert "type changed country" in status(r, "project", "columns").detail


def test_extra_column_only_warns(setup):
    r = run(*setup, "ALTER TABLE project ADD COLUMN sector VARCHAR")
    assert r.ok and status(r, "project", "columns").status == "warn"


def test_duplicate_or_blank_key_fails(setup):
    r = run(*setup, "INSERT INTO project VALUES ('P1', 'KE'), (NULL, 'KE')")
    d = status(r, "project", "key_unique")
    assert d.status == "fail" and "duplicate" in d.detail and "blank key" in d.detail


def test_too_few_rows_fails(setup):
    r = run(*setup, "DELETE FROM project")
    assert status(r, "project", "min_rows").status == "fail"


def test_a_known_issue_that_is_gone_asks_to_be_removed(setup):
    r = run(*setup, "DELETE FROM notice WHERE rowid = 0")
    assert status(r, "notice", "key_unique").status == "warn"


def test_a_table_defined_twice_is_refused(setup):
    root, _ = setup
    (root / "v0" / "again.yaml").write_text(CONTRACT)
    with pytest.raises(ValueError, match="defined twice"):
        contract.load("v0", root)


def test_the_shipped_contract_loads():
    tables = contract.load("v0")
    assert len(tables) == 24 and tables["package"].key == ["package_id"]
