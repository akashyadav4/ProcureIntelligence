"""The current data model, described from the serving contract and measured on a data source.

Every table of the contract with its kind (observation, entity, link, evidence or derived; docs/data/data-model.md),
the entity it becomes in the target model, its key, columns and row count; and every reference between tables
(written in the contract as `references:`) with how many rows set it and how many point at nothing (orphans).
The admin Data page draws this as a diagram; GET /data/model serves it.
"""
from __future__ import annotations

from procintel.datasource import contract
from procintel.datasource.base import DataSource

KINDS = {
    "observation": "what one source said, as received",
    "entity": "the thing itself, with one stable id",
    "link": "a connection between two tables",
    "evidence": "documents and what is cut out of them for search",
    "derived": "computed by the backend from other tables",
}


def _q(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _measure(source: DataSource, table: str, col: str, to_table: str, to_col: str) -> tuple[int, int]:
    """(rows that set the column, rows whose value is not found in the referenced table)."""
    child = source.read(table).project(f"{_q(col)} AS v").filter("v IS NOT NULL")
    parent = source.read(to_table).project(f"{_q(to_col)} AS k")
    filled = child.aggregate("count(*)").fetchall()[0][0]
    orphans = child.join(parent, "v = k", how="anti").aggregate("count(*)").fetchall()[0][0]
    return filled, orphans


def describe(source: DataSource, version: str | None = None) -> dict:
    tables = contract.load(version)
    std = contract.load_standard(version)
    present = {t.name: t for t in source.tables()}
    out_tables, refs = [], []
    for name, t in sorted(tables.items(), key=lambda kv: (kv[1].topic, kv[0])):
        info = present.get(name)
        out_tables.append({
            "name": name, "topic": t.topic, "kind": t.kind, "target": t.target, "description": t.description,
            "builtBy": t.built_by, "key": t.key, "columns": t.columns, "present": info is not None,
            "rows": info.rows if info else None,
            "standardColumns": sorted(std.columns) if std else [],
        })
        for col, ref in t.references.items():
            to_table, _, to_col = ref["to"].partition(".")
            filled = orphans = None
            if info is not None and to_table in present:
                filled, orphans = _measure(source, name, col, to_table, to_col)
            refs.append({"from": name, "column": col, "to": to_table, "toColumn": to_col, "note": ref.get("note"),
                         "rowsSet": filled, "orphans": orphans})
    return {"version": version or contract.selected_version(), "source": source.name, "kinds": KINDS,
            "tables": out_tables, "references": refs}
