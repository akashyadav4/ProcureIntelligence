"""The sync (procintel.datasource.sync) from the reference dataset into a scratch serving store."""
import hashlib
import shutil
from pathlib import Path

import duckdb
import pytest

from procintel.datasource import sync
from procintel.datasource.local import LocalSource
from procintel.datasource.parquet import ParquetSource

REFERENCE = Path(__file__).resolve().parents[1] / "fixtures" / "reference"


def digest(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


@pytest.fixture
def store(tmp_path, monkeypatch):
    """A serving store holding the reference tables with fewer passages, plus app state the sync must keep."""
    monkeypatch.delenv("PROCINTEL_VECTOR_URL", raising=False)
    monkeypatch.delenv("PROCINTEL_DB_URL", raising=False)
    p = tmp_path / "procintel.duckdb"
    con = duckdb.connect(str(p))
    for f in REFERENCE.glob("*.parquet"):
        con.execute(f'CREATE TABLE "{f.stem}" AS SELECT * FROM read_parquet(?)', [str(f)])
    con.execute("DELETE FROM chunk WHERE seq > 10")
    con.execute("CREATE TABLE shadow (name VARCHAR PRIMARY KEY, status VARCHAR)")
    con.execute("INSERT INTO shadow VALUES ('trial', 'built')")
    con.close()
    return p, tmp_path / "ops.duckdb"


@pytest.fixture
def reference():
    s = ParquetSource(REFERENCE)
    yield s
    s.close()


def test_dry_run_reports_and_changes_nothing(store, reference):
    p, ops = store
    before = digest(p)
    r = sync.run(reference, apply=False, db_path=p, ops_db=ops)
    assert r["status"] == "dry-run" and r["mode"] == "dry-run"
    assert r["tables"]["chunk"]["incoming"] == 379 and r["tables"]["chunk"]["current"] < 379
    assert digest(p) == before


def test_apply_replaces_contract_tables_keeps_app_state_and_reloads(store, reference):
    p, ops = store
    reloaded = []
    r = sync.run(reference, apply=True, db_path=p, ops_db=ops, reload=lambda: reloaded.append(1))
    assert r["status"] == "applied", r["error"]
    assert [s["step"] for s in r["steps"]] == ["check", "copy", "verify", "swap"]
    assert reloaded == [1]
    s = LocalSource(p)
    rows = {t.name: t.rows for t in s.tables()}
    s.close()
    assert rows["chunk"] == 379
    con = duckdb.connect(str(p), read_only=True)
    assert con.execute("SELECT * FROM shadow").fetchall() == [("trial", "built")]   # app state kept
    con.close()
    assert (p.parent / "procintel.before-sync.duckdb").exists()
    assert not (p.parent / "procintel.next.duckdb").exists()
    assert r["as_of"] == "2026-11-01T19:18:03.706756"


def test_a_source_failing_the_contract_is_refused_and_nothing_changes(store, tmp_path):
    p, ops = store
    broken = tmp_path / "broken"
    shutil.copytree(REFERENCE, broken)
    (broken / "package.parquet").unlink()
    before = digest(p)
    s = ParquetSource(broken)
    r = sync.run(s, apply=True, db_path=p, ops_db=ops)
    s.close()
    assert r["status"] == "refused" and "package.present" in r["error"]
    assert digest(p) == before


def test_a_failure_after_the_copy_leaves_the_store_untouched(store, reference, monkeypatch):
    p, ops = store
    before = digest(p)
    real = sync._rows
    calls = []

    def short_on_verify(source, names):
        calls.append(1)
        rows = real(source, names)
        return {**rows, "chunk": 1} if len(calls) == 3 else rows   # 1 incoming, 2 current, 3 the new copy
    monkeypatch.setattr(sync, "_rows", short_on_verify)
    r = sync.run(reference, apply=True, db_path=p, ops_db=ops)
    assert r["status"] == "failed" and "verification" in r["error"]
    assert digest(p) == before and not (p.parent / "procintel.next.duckdb").exists()


def test_the_serving_store_cannot_sync_from_itself(store):
    p, ops = store
    s = LocalSource(p)
    r = sync.run(s, apply=True, db_path=p, ops_db=ops)
    s.close()
    assert r["status"] == "failed" and "itself" in r["error"]


def test_history_lists_runs_newest_first(store, reference):
    p, ops = store
    first = sync.run(reference, db_path=p, ops_db=ops)
    second = sync.run(reference, db_path=p, ops_db=ops)
    h = sync.history(ops_db=ops)
    assert [x["id"] for x in h] == [second["id"], first["id"]]
    assert h[0]["tables"]["chunk"]["incoming"] == 379 and h[0]["steps"][0]["step"] == "check"
    assert set(h[0]) >= {"id", "started_at", "finished_at", "source", "mode", "status", "as_of", "error"}   # the page reads these
    assert h[0]["started_at"].startswith("20") and h[0]["finished_at"] and h[0]["as_of"].startswith("2026-11-01")
