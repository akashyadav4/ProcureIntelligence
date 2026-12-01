"""The current data model (procintel.datamodel.schema) described from the contract and measured on a source."""
from pathlib import Path

import pytest

from procintel.datamodel import schema
from procintel.datasource import contract
from procintel.datasource.parquet import ParquetSource

REFERENCE = Path(__file__).resolve().parents[1] / "fixtures" / "reference"


def test_every_contract_table_has_a_kind_and_every_reference_resolves():
    tables = contract.load("v0")
    assert all(t.kind in schema.KINDS for t in tables.values())
    assert sum(len(t.references) for t in tables.values()) == 26


def test_a_reference_to_an_unknown_column_is_refused(tmp_path):
    (tmp_path / "v0").mkdir()
    (tmp_path / "v0" / "t.yaml").write_text("""
tables:
  a:
    key: [id]
    columns: {id: VARCHAR, b_id: VARCHAR}
    references: {b_id: {to: b.nope}}
  b:
    key: [id]
    columns: {id: VARCHAR}
""")
    with pytest.raises(ValueError, match="does not name contract columns"):
        contract.load("v0", tmp_path)


def test_describe_counts_rows_and_orphans():
    s = ParquetSource(REFERENCE)
    d = schema.describe(s, "v0")
    s.close()
    tables = {t["name"]: t for t in d["tables"]}
    assert len(tables) == 24 and tables["chunk"]["rows"] == 379 and tables["package"]["kind"] == "entity"
    refs = {(r["from"], r["column"]): r for r in d["references"]}
    assert refs[("chunk", "doc_id")] == {**refs[("chunk", "doc_id")], "to": "document_m", "orphans": 0, "rowsSet": 379}
    gpn = refs[("notice_m", "package_id")]
    assert gpn["orphans"] == 1 and "General Procurement" in gpn["note"]    # project-level notices have no package
