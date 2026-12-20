"""A refresh whose optional extras cannot be fetched still finishes; one whose core data cannot be fetched fails and says which step."""
import json

import pytest
import requests

from procintel.core import db
from procintel.ingestion import contract_awards, refresh, source_guard as guard


@pytest.fixture
def quiet_refresh(tmp_path, monkeypatch):
    """Every step of the refresh replaced by one that does nothing, so that a test sets what fails."""
    path = tmp_path / "p.duckdb"
    monkeypatch.setattr(refresh.intake, "require_on", lambda *_: None)
    monkeypatch.setattr(refresh, "snapshot", lambda *_a, **_k: {"docs": {}, "notices": set(), "status": {}, "labelled_packages": 0,
                                                              "chunks": 0, "model": {}})
    calls = []

    def stub(owner, name):
        monkeypatch.setattr(owner, name, lambda *a, **k: calls.append(name) or 0)
    for owner, name in [(refresh.ingest, "run"), (refresh.history, "record_db"), (refresh.tables, "build"),
                        (refresh.contract_awards, "build"), (refresh.wgi, "build"), (refresh.chunk, "build"),
                        (refresh.entities, "build"), (refresh.sectors, "build"), (refresh.ratings, "build"),
                        (refresh.procurement_rating, "build"), (refresh.evidence, "build"), (refresh.fx, "build"),
                        (refresh.standard, "apply_db"), (refresh.coverage, "build_db"), (refresh.predict, "main"),
                        (refresh, "_evaluate")]:
        stub(owner, name)
    monkeypatch.setattr(refresh.embed, "available", lambda: False)
    monkeypatch.setattr(refresh.decide, "available", lambda: False)
    monkeypatch.setattr(refresh.detect, "reconcile", lambda: {})
    guard.take_warnings()
    return path, calls


def log(path):
    con = db.connect(path)
    row = con.execute("SELECT status, changes, error FROM refresh_log").fetchone()
    con.close()
    return row[0], json.loads(row[1]), row[2]


def test_an_optional_step_that_fails_does_not_end_the_refresh(quiet_refresh, monkeypatch):
    path, calls = quiet_refresh

    def down(*_a, **_k):
        raise guard.Unavailable("search.worldbank.org/indicator/GOV_WGI_CC.EST is not answering")
    monkeypatch.setattr(refresh.wgi, "build", down)
    refresh.run(db_path=path)
    status, changes, error = log(path)
    assert status == "ok" and error is None
    assert changes["warnings"] == ["governance indicators (WGI): Unavailable: search.worldbank.org/indicator/GOV_WGI_CC.EST is not answering"]
    assert "predict" not in calls and "main" in calls   # the steps after it ran


def test_warnings_from_the_pull_itself_are_in_the_log(quiet_refresh, monkeypatch):
    path, _ = quiet_refresh
    monkeypatch.setattr(refresh.tables, "build", lambda *a, **k: guard.warn("cpia skipped"))
    refresh.run(db_path=path)
    assert log(path)[1]["warnings"] == ["cpia skipped"]


def test_a_core_step_that_fails_still_ends_the_refresh_and_names_the_step(quiet_refresh, monkeypatch):
    path, calls = quiet_refresh

    def down(*_a, **_k):
        raise guard.Unavailable("search.worldbank.org/api/v2 is not answering")
    monkeypatch.setattr(refresh.ingest, "run", down)
    with pytest.raises(refresh.RefreshFailed) as e:
        refresh.run(db_path=path)
    assert "ingest (fresh listings, keep existing ICRs): Unavailable" in e.value.error
    assert log(path)[0] == "failed" and "build" not in calls


# -- contract awards ----------------------------------------------------------------------------------------------

class Reply:
    def __init__(self, status, body=None):
        self.status_code, self._body = status, body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(response=self)

    def json(self):
        return self._body


def test_contract_awards_gives_up_after_three_projects_in_a_row_and_keeps_what_it_had(tmp_path, monkeypatch):
    monkeypatch.setattr(contract_awards.time, "sleep", lambda *_: None)
    path = tmp_path / "p.duckdb"
    con = db.connect(path)
    con.execute("CREATE TABLE project (project_id VARCHAR)")
    con.execute("INSERT INTO project VALUES " + ", ".join(f"('P{i:06d}')" for i in range(10)))
    con.execute("""CREATE TABLE contract_award (project_id VARCHAR, contract_ref VARCHAR, description VARCHAR, signing_date DATE,
        category VARCHAR, method VARCHAR, review_type VARCHAR, supplier VARCHAR, supplier_id VARCHAR, supplier_country VARCHAR,
        amount_usd DOUBLE, wb_contract_number VARCHAR, as_of_date DATE, firm_id BIGINT)""")
    con.execute("INSERT INTO contract_award (project_id, contract_ref) VALUES ('P000003', 'old-1')")
    con.close()
    asked = []

    def get(url, params=None, timeout=None):
        asked.append(params["filter"])
        return Reply(502)
    monkeypatch.setattr(contract_awards, "fetch_project", lambda pid: contract_awards.fetch(f"project_id='{pid}'", get))   # never the network
    out = contract_awards.build(path, pause=0)
    assert out["failed"] and len(out["failed"]) == 3        # three projects tried, then the source was given up
    assert len(asked) == 3 * 3                              # each tried three times, no more
    con = db.connect(path)
    assert con.execute("SELECT contract_ref FROM contract_award").fetchall() == [("old-1",)]   # the earlier rows are still there
    assert any("contract awards: stopped after 0 of 10 projects" in w for w in guard.take_warnings())
