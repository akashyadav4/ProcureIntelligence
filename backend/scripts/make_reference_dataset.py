"""Write the small reference dataset (tests/fixtures/reference/): every serving-contract table, cut down to two projects.

Projects P179737 (Kosovo) and P162149 (Dominica) were picked on 2026-11-11 because each has rows in every contract
table. All rows come from public World Bank data. The data source contract tests run on this folder without a
workspace or the full database.

    PYTHONPATH=src .venv/bin/python scripts/make_reference_dataset.py
"""
from __future__ import annotations

import shutil
import tempfile
from pathlib import Path

import duckdb

from procintel.core import paths
from procintel.datasource import contract
from procintel.datasource.local import LocalSource
from procintel.datasource.parquet import export

PROJECTS = ("P179737", "P162149")
OUT = paths.ROOT / "tests" / "fixtures" / "reference"

# Each table's rows for the chosen projects, in terms of tables already cut (src = the full database).
CUT = {
    "project": "SELECT * FROM src.project WHERE project_id IN {p}",
    "projects": "SELECT * FROM src.projects WHERE project_id IN {p}",
    "project_place": "SELECT * FROM src.project_place WHERE project_id IN {p}",
    "project_evidence": "SELECT * FROM src.project_evidence WHERE project_id IN {p}",
    "package": "SELECT * FROM src.package WHERE project_id IN {p}",
    "notice_m": "SELECT * FROM src.notice_m WHERE project_id IN {p}",
    "notices": "SELECT * FROM src.notices WHERE project_id IN {p}",
    "contract_award": "SELECT * FROM src.contract_award WHERE project_id IN {p}",
    "award_supplier": "SELECT * FROM src.award_supplier WHERE package_id IN (SELECT package_id FROM package)",
    "supplier": "SELECT * FROM src.supplier WHERE firm_id IN (SELECT firm_id FROM award_supplier)",
    "document_project": "SELECT * FROM src.document_project WHERE project_id IN {p}",
    "documents": "SELECT * FROM src.documents WHERE doc_id IN (SELECT doc_id FROM document_project)",
    "document_m": "SELECT * FROM src.document_m WHERE doc_id IN (SELECT doc_id FROM document_project)",
    "doc_table": "SELECT * FROM src.doc_table WHERE doc_id IN (SELECT doc_id FROM document_project)",
    "rating_check": "SELECT * FROM src.rating_check WHERE doc_id IN (SELECT doc_id FROM document_project)",
    "procurement_check": "SELECT * FROM src.procurement_check WHERE doc_id IN (SELECT doc_id FROM document_project)",
    "chunk": "SELECT * FROM src.chunk WHERE doc_id IN (SELECT doc_id FROM document_project)",
    "chunk_vec": "SELECT * FROM src.chunk_vec WHERE chunk_id IN (SELECT chunk_id FROM chunk)",
    "chunk_tag": "SELECT * FROM src.chunk_tag WHERE chunk_id IN (SELECT chunk_id FROM chunk)",
    "chunk_problem": "SELECT * FROM src.chunk_problem WHERE chunk_id IN (SELECT chunk_id FROM chunk)",
    "package_vec": "SELECT * FROM src.package_vec WHERE package_id IN (SELECT package_id FROM package)",
    "country": "SELECT * FROM src.country WHERE country_code IN (SELECT country_code FROM project)",
    "cpia": "SELECT * FROM src.cpia WHERE country_code IN (SELECT country_code FROM project)",
    "wgi": "SELECT * FROM src.wgi WHERE country_code IN (SELECT country_code FROM project)",
}


def main() -> None:
    tables = contract.load("v0")
    assert set(CUT) == set(tables), f"cut rules and contract differ: {set(CUT) ^ set(tables)}"
    work = Path(tempfile.mkdtemp(prefix="procintel-ref-"))
    try:
        db = work / "reference.duckdb"
        con = duckdb.connect(str(db))
        con.execute(f"ATTACH '{paths.DB_PATH}' AS src (READ_ONLY)")
        p = "(" + ", ".join(f"'{x}'" for x in PROJECTS) + ")"
        for t, sql in CUT.items():
            con.execute(f'CREATE TABLE "{t}" AS {sql.format(p=p)}')
        con.execute("CREATE TABLE refresh_log AS SELECT * FROM src.refresh_log WHERE status = 'ok' "
                    "ORDER BY finished_at DESC LIMIT 1")   # gives the export its as_of
        con.close()
        if OUT.exists():
            shutil.rmtree(OUT)
        src = LocalSource(db)
        try:
            counts = export(src, OUT, sorted(CUT))
        finally:
            src.close()
    finally:
        shutil.rmtree(work)
    for t, n in counts.items():
        print(f"{t}: {n}")


if __name__ == "__main__":
    main()
