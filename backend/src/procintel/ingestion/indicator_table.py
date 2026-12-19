"""Fetches indicator series country by country without letting one failing indicator stop the rest, and replaces a table
without losing what it held for the indicators that could not be fetched.

The indicator API (api.worldbank.org) can answer 502 to some indicators for days (checked 2026-12-19: every IQ.CPA.*, GOV_WGI_* and
PA.NUS.FCRF request failed at once while SP.POP.TOTL worked). procintel.ingestion.source_guard closes such an indicator after a few
failures; here it is skipped for the remaining countries, a warning says so, and the table keeps its earlier rows for it.
"""
from __future__ import annotations

import duckdb
import pandas as pd

from procintel.ingestion import source_guard as guard
from procintel.ingestion.wb_client import WBClient


def fetch(client: WBClient, countries: list[str], codes: dict[str, str]) -> tuple[list[dict], dict[str, str]]:
    """Rows (country_code, year, indicator, value) for the codes {source code: short name}, and {short name: why} for the codes
    that were skipped because the source would not give them."""
    rows: list[dict] = []
    skipped: dict[str, str] = {}
    for cc in countries:
        for code, short in codes.items():
            if short in skipped:
                continue
            try:
                series = client.indicator(cc, code, per_page=80)
            except guard.Unavailable as e:
                skipped[short] = str(e)
                guard.warn(f"{short} ({code}) skipped: {e}")
                continue
            except guard.SourceError:
                continue   # this country only; the breaker closes the indicator if it keeps happening
            for r in series:
                if r.get("value") is not None:
                    rows.append({"country_code": cc, "year": int(r["date"]), "indicator": short, "value": float(r["value"])})
    return rows, skipped


def replace(con: duckdb.DuckDBPyConnection, table: str, rows: list[dict], skipped: dict[str, str]) -> int:
    """Makes `table` the fetched rows, plus the rows it already had for the skipped indicators. With nothing fetched and something
    skipped, the table is left as it was. Returns the rows now in the table."""
    df = pd.DataFrame(rows, columns=["country_code", "year", "indicator", "value"])
    had = bool(con.execute("SELECT 1 FROM information_schema.tables WHERE table_name = ?", [table]).fetchone())
    if skipped and had:
        if df.empty:
            return con.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
        names = list(skipped)
        old = con.execute(f"SELECT country_code, year, indicator, value FROM {table} WHERE indicator IN ({', '.join('?' * len(names))})",
                          names).df()
        df = pd.concat([df, old], ignore_index=True)
    con.execute(f"CREATE OR REPLACE TABLE {table} AS SELECT * FROM df")
    return len(df)
