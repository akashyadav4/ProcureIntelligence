"""The coverage report: how much data there is per source, region and year, and the gaps, stated with their numbers.

build() measures the main database and returns
    rows   one row per (source, table, region, year, measure): rows per year by region for every dated table
    gaps   named gaps, each with its numbers and what it means for answers
    langs  documents per language
and save() writes them to ops.coverage and ops.coverage_gaps (replaced on each run) for the admin Data page.
Everything is computed; nothing in the text is typed in by hand except the meaning of each gap.

    python -m procintel.datamodel.coverage            # print and save the report
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import duckdb

from procintel.core import db, paths
from procintel.datamodel.standard import _exists, utc_session

# table -> (source, date expression, region join) for the per-year counts
DATED = {
    "projects": ("wb.projects", "board_approval", "SELECT t.*, t.region AS _region FROM projects t"),
    "notices": ("wb.procnotices", "notice_date",
                "SELECT t.*, c.region AS _region FROM notices t LEFT JOIN project p USING (project_id) "
                "LEFT JOIN country c USING (country_code)"),
    "package": ("derived from wb.procnotices", "tender_start",
                "SELECT t.*, c.region AS _region FROM package t LEFT JOIN project p USING (project_id) "
                "LEFT JOIN country c USING (country_code)"),
    "contract_award": ("wb.finances_one.contract_awards", "signing_date",
                       "SELECT t.*, c.region AS _region FROM contract_award t LEFT JOIN project p USING (project_id) "
                       "LEFT JOIN country c USING (country_code)"),
    "documents": ("wb.documents", "doc_date",
                  "SELECT t.*, any_value(c.region) AS _region FROM documents t LEFT JOIN document_project d USING (doc_id) "
                  "LEFT JOIN project p ON p.project_id = d.project_id LEFT JOIN country c USING (country_code) "
                  "GROUP BY ALL"),
    "cpia": ("wb.indicators.cpia", "make_date(year::INTEGER, 1, 1)",
             "SELECT t.*, c.region AS _region FROM cpia t LEFT JOIN country c USING (country_code)"),
    "wgi": ("wb.indicators.wgi", "make_date(year::INTEGER, 1, 1)",
            "SELECT t.*, c.region AS _region FROM wgi t LEFT JOIN country c USING (country_code)"),
}
FRAMEWORK_START = "2016-07-01"   # the World Bank Procurement Framework applies to projects from 1 July 2016


def _one(con, sql: str, params: list | None = None):
    return con.execute(sql, params or []).fetchall()[0]


def _rows(con) -> list[dict]:
    out = []
    for t, (src, date, joined) in DATED.items():
        if not _exists(con, t):
            continue
        for region, year, n in con.execute(f"""SELECT coalesce(_region, 'Unknown'), year({date}), count(*)
                                               FROM ({joined}) GROUP BY ALL ORDER BY 1, 2""").fetchall():
            out.append({"source": src, "table": t, "region": region, "year": year, "measure": "rows", "value": n})
    return out


def _gaps(con) -> list[dict]:
    gaps = []

    def gap(source: str, name: str, numbers: dict, meaning: str) -> None:
        gaps.append({"source": source, "gap": name, "numbers": numbers, "meaning": meaning})

    if _exists(con, "contract_award"):
        first, last, n = _one(con, "SELECT min(signing_date)::VARCHAR, max(signing_date)::VARCHAR, count(*) FROM contract_award")
        gap("wb.finances_one.contract_awards", "Contract awards before FY2020 not loaded",
            {"rows": n, "firstSigning": first, "lastSigning": last},
            "Awards signed before the first date are missing: the FY2001-2016 dataset (DS01004) is not loaded and "
            "FY2017-19 is in neither dataset. Supplier history and award checks cover only the loaded years.")
    if _exists(con, "package"):
        n, no_date, before = _one(con, f"""SELECT count(*), count(*) FILTER (WHERE tender_start IS NULL),
                                           count(*) FILTER (WHERE tender_start < TIMESTAMPTZ '{FRAMEWORK_START}')
                                           FROM package""")
        gap("derived from wb.procnotices", "Packages without a tender date",
            {"packages": n, "withoutTenderDate": no_date, "share": round(no_date / n, 3) if n else None},
            "A package with no dated tender notice cannot give a tender-to-award time, so timeline estimates learn "
            "from the dated packages only.")
        gap("derived from wb.procnotices", "Packages tendered before the 2016 Procurement Framework",
            {"before": before, "frameworkStart": FRAMEWORK_START},
            "Rules and methods changed on 1 July 2016; packages before it are kept but are not like-for-like "
            "comparables for packages after it.")
    if _exists(con, "notices"):
        before, after, first = _one(con, f"""SELECT count(*) FILTER (WHERE notice_date < TIMESTAMPTZ '{FRAMEWORK_START}'),
                                             count(*) FILTER (WHERE notice_date >= TIMESTAMPTZ '{FRAMEWORK_START}'),
                                             min(notice_date)::VARCHAR FROM notices""")
        gap("wb.procnotices", "The 2016 break in notices", {"before": before, "after": after, "firstNotice": first},
            "Notices before the Procurement Framework are few; statistics over time start in practice in 2016.")
    if _exists(con, "notices_history"):
        since = _one(con, "SELECT min(_valid_from)::VARCHAR FROM notices_history")[0]
        gap("wb.procnotices", "Notice and document versions before history started", {"historySince": since},
            "Every version is kept from this date; versions replaced earlier were never stored, so a point-in-time "
            "view before it shows only the version current then.")
    if _exists(con, "chunk") and _exists(con, "chunk_tag"):
        n, untagged = _one(con, "SELECT count(*), count(*) FILTER (WHERE chunk_id NOT IN (SELECT chunk_id FROM chunk_tag)) "
                                "FROM chunk")
        gap("derived:procintel.ingestion.tag", "Passages without a topic tag", {"passages": n, "untagged": untagged},
            "Untagged passages are still searched, but filters by topic do not find them.")
    if _exists(con, "cpia"):
        y = _one(con, "SELECT max(year) FROM cpia")[0]
        gap("wb.indicators.cpia", "Countries without CPIA scores", {"latestYear": y,
            "countriesWithout": _one(con, "SELECT count(*) FROM country WHERE country_code NOT IN (SELECT country_code FROM cpia)")[0]},
            "CPIA is published mainly for IDA-eligible countries; a country without scores gets no CPIA features in "
            "timeline estimates.")
    return gaps


def _langs(con) -> dict:
    if not _exists(con, "doc_lang"):
        return {}
    return dict(con.execute("SELECT lang, count(*) FROM doc_lang GROUP BY 1 ORDER BY 2 DESC").fetchall())


def build(con: duckdb.DuckDBPyConnection) -> dict:
    with utc_session(con):
        return {"builtAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "rows": _rows(con),
                "gaps": _gaps(con), "langs": _langs(con)}


def save(report: dict, ops_db=None) -> None:
    con = db.connect(ops_db or paths.OPS_DB)
    try:
        con.execute("CREATE OR REPLACE TABLE coverage (source VARCHAR, tbl VARCHAR, region VARCHAR, year INTEGER, "
                    "measure VARCHAR, value BIGINT, built_at VARCHAR)")
        if report["rows"]:
            con.executemany("INSERT INTO coverage VALUES (?, ?, ?, ?, ?, ?, ?)",
                            [[r["source"], r["table"], r["region"], r["year"], r["measure"], r["value"], report["builtAt"]]
                             for r in report["rows"]])
        con.execute("CREATE OR REPLACE TABLE coverage_gaps (source VARCHAR, gap VARCHAR, numbers JSON, meaning VARCHAR, "
                    "built_at VARCHAR)")
        if report["gaps"]:
            con.executemany("INSERT INTO coverage_gaps VALUES (?, ?, ?, ?, ?)",
                            [[g["source"], g["gap"], json.dumps(g["numbers"]), g["meaning"], report["builtAt"]]
                             for g in report["gaps"]])
        con.execute("CREATE OR REPLACE TABLE coverage_meta (built_at VARCHAR, langs JSON)")
        con.execute("INSERT INTO coverage_meta VALUES (?, ?)", [report["builtAt"], json.dumps(report["langs"])])
    finally:
        con.close()


def load(ops_db=None) -> dict | None:
    """The saved report, or None before the first run."""
    p = Path(ops_db or paths.OPS_DB)
    if db.backend() == "duckdb" and not p.exists():
        return None
    con = db.connect(p, read_only=True)
    try:
        if not _exists(con, "coverage_meta"):
            return None
        built, langs = con.execute("SELECT built_at, langs FROM coverage_meta").fetchall()[0]
        rows = [{"source": s, "table": t, "region": r, "year": y, "measure": m, "value": v}
                for s, t, r, y, m, v in con.execute("SELECT source, tbl, region, year, measure, value FROM coverage "
                                                    "ORDER BY 2, 3, 4").fetchall()]
        gaps = [{"source": s, "gap": g, "numbers": json.loads(n), "meaning": m}
                for s, g, n, m in con.execute("SELECT source, gap, numbers, meaning FROM coverage_gaps").fetchall()]
    finally:
        con.close()
    return {"builtAt": built, "rows": rows, "gaps": gaps, "langs": json.loads(langs)}


def build_db(db_path=None, ops_db=None) -> dict:
    con = db.connect(db_path or paths.DB_PATH, read_only=True)
    try:
        report = build(con)
    finally:
        con.close()
    save(report, ops_db)
    return report


if __name__ == "__main__":
    r = build_db()
    for g in r["gaps"]:
        print(f"- {g['gap']} ({g['source']}): {g['numbers']}")
    print(f"{len(r['rows'])} coverage rows; languages {r['langs']}")
    sys.exit(0)
