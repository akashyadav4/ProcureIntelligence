"""The live state of the whole data path, for the admin Data page: one call returns every layer and how data flows.

overview() reports the upstream connectors, the ingestion refresh, the lakehouse (target), the data sources, the serving
contract, the sync, the serving stores and the API, each with a status, and the same as a graph of nodes and edges
(`graph`), so a screen can draw the flow without knowing the parts. A new data source or connector appears on its own.

Cheap enough to call every few seconds: the contract check of the local source takes about 0.2 s. Other sources are
checked only when asked (check_source), because a warehouse query can take a while and cost money; the last result
is kept and shown.
"""
from __future__ import annotations

import os
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

from procintel.core import db, paths
from procintel.datasource import SOURCES, contract, selected, sync
from procintel.datasource.base import DataSourceError

_checks: dict[str, dict] = {}          # source name -> last contract report (as_dict) with "checkedAt" and "seconds"
_lock = threading.Lock()


def _iso(v) -> str | None:
    if v is None:
        return None
    if isinstance(v, datetime):
        return (v.astimezone(timezone.utc).replace(tzinfo=None) if v.tzinfo else v).isoformat() + "Z"
    return str(v)


def source_settings(name: str) -> dict:
    """What a source is configured with (names and whether a secret is set; never a secret's value)."""
    env = os.environ.get
    if name == "local":
        return {"configured": True, "store": db.backend(), "path": str(paths.DB_PATH) if db.backend() == "duckdb" else None}
    if name == "parquet":
        d = env("PROCINTEL_PARQUET_DIR", "").strip()
        return {"configured": bool(d) and Path(d).expanduser().is_dir(), "folder": d or None}
    if name == "databricks":
        token_var = env("PROCINTEL_DATABRICKS_TOKEN", "").strip() or "PROCINTEL_DATABRICKS"
        host, schema = env("PROCINTEL_DATABRICKS_HOST", "").strip(), env("PROCINTEL_DATABRICKS_SCHEMA", "").strip()
        return {"configured": bool(host and schema and env(token_var)), "host": host or None, "schema": schema or None,
                "warehouse": env("PROCINTEL_DATABRICKS_WAREHOUSE", "").strip() or None, "tokenVar": token_var,
                "tokenSet": bool(env(token_var))}
    return {"configured": True}


def check_source(name: str, version: str | None = None) -> dict:
    """Check one source against the serving contract now; the report, also kept for overview()."""
    from procintel import datasource
    t = time.time()
    try:
        src = datasource.get(name)
        try:
            out = contract.check(src, version).as_dict()
            out["asOf"] = _iso(src.as_of())
            out["tables"] = len(src.tables())
        finally:
            src.close()
    except (DataSourceError, FileNotFoundError, OSError) as e:
        out = {"source": name, "ok": False, "error": str(e), "version": version or contract.selected_version()}
    out["checkedAt"] = _iso(datetime.now(timezone.utc))
    out["seconds"] = round(time.time() - t, 2)
    with _lock:
        _checks[name] = out
    return out


def _serving(contract_tables: dict) -> dict:
    from procintel.datasource.local import LocalSource
    out: dict = {"backend": db.backend()}
    try:
        s = LocalSource()
        try:
            tables = {t.name: t.rows for t in s.tables()}
            out.update(asOf=_iso(s.as_of()), tables=len(tables), rows=sum(tables.values()),
                       contractRows={n: tables.get(n) for n in sorted(contract_tables)})
        finally:
            s.close()
        if db.backend() == "duckdb" and paths.DB_PATH.exists():
            out["sizeMB"] = round(paths.DB_PATH.stat().st_size / 1e6, 1)
            backup = paths.DB_PATH.with_name(paths.DB_PATH.stem + ".before-sync.duckdb")
            out["rollbackCopy"] = _iso(datetime.fromtimestamp(backup.stat().st_mtime, timezone.utc)) if backup.exists() else None
    except Exception as e:  # noqa: BLE001 - the page must still render when the store cannot be read
        out["error"] = f"{type(e).__name__}: {e}"
    return out


def _refresh() -> dict | None:
    """The last run of the ingestion refresh (procintel.ingestion.refresh)."""
    try:
        con = db.connect(read_only=True)
        try:
            if not con.execute("SELECT 1 FROM duckdb_tables() WHERE table_name = 'refresh_log' "
                               "AND schema_name = current_schema()").fetchall():
                return None
            r = con.execute("SELECT started_at::VARCHAR, finished_at::VARCHAR, status, steps::VARCHAR, error "
                            "FROM refresh_log ORDER BY started_at DESC LIMIT 1").fetchall()
        finally:
            con.close()
    except Exception:  # noqa: BLE001
        return None
    if not r:
        return None
    import json
    s, f, st, steps, err = r[0]
    return {"startedAt": s, "finishedAt": f, "status": st, "error": err,
            "steps": [{"step": a, "seconds": b} for a, b in json.loads(steps or "[]")]}


def _connectors() -> list[dict]:
    try:
        from procintel.pipeline import connectors
        rows = connectors.status()
    except Exception:  # noqa: BLE001
        return []
    keep = ("name", "source", "mode", "every", "lastRead", "lastSuccess", "lastError", "failures", "nextRead", "due")
    return [{k: r.get(k) for k in keep} | {"enabled": r.get("settings", {}).get("enabled", True)} for r in rows]


def _jobs() -> list[dict]:
    try:
        from procintel.jobs import store
        return [{k: j.get(k) for k in ("id", "kind", "status", "reason", "created_at", "started_at", "finished_at", "error")}
                for j in store.recent(15)]
    except Exception:  # noqa: BLE001
        return []


def intake_state() -> dict:
    """The intake switch (procintel.core.intake) and the source-reading jobs it is holding."""
    from procintel.core import intake
    out = intake.state()
    try:
        from procintel.jobs import store
        out["held"] = [{"id": j["id"], "kind": j["kind"], "reason": j["reason"]} for j in store.recent(100)
                       if j["kind"] in intake.INTAKE_JOBS and j["status"] == "pending"] if not out["on"] else []
    except Exception:  # noqa: BLE001
        out["held"] = []
    return out


def _coverage() -> dict | None:
    """The last coverage report (procintel.datamodel.coverage): gaps, languages, and rows per source and year."""
    try:
        from procintel.datamodel import coverage
        return coverage.load()
    except Exception:  # noqa: BLE001
        return None


def _versions() -> dict:
    """Kept versions of notices and documents (procintel.datamodel.history): rows, current, removed, since when."""
    out: dict = {}
    try:
        con = db.connect(read_only=True)
        try:
            for t in ("notices", "documents"):
                h = f"{t}_history"
                if con.execute("SELECT 1 FROM duckdb_tables() WHERE table_name = ? AND schema_name = current_schema()",
                               [h]).fetchall():
                    n, cur, rem, since = con.execute(
                        f"SELECT count(*), count(*) FILTER (WHERE _is_current AND NOT _removed), "
                        f"count(*) FILTER (WHERE _removed), min(_valid_from)::VARCHAR FROM {h}").fetchall()[0]
                    out[t] = {"versions": n, "current": cur, "removed": rem, "since": since}
        finally:
            con.close()
    except Exception:  # noqa: BLE001
        pass
    return out


def _health(ok: bool | None, warn: bool = False) -> str:
    return "unknown" if ok is None else ("fail" if not ok else ("warn" if warn else "ok"))


def overview() -> dict:
    version = contract.selected_version()
    try:
        contract_tables = contract.load(version)
        contract_error = None
    except (FileNotFoundError, ValueError) as e:
        contract_tables, contract_error = {}, str(e)
    chosen = selected()
    if "local" not in _checks or (chosen == "local"):
        check_source("local", version)          # cheap: keeps the local check live
    with _lock:
        checks = dict(_checks)
    sources = [{"name": n, "selected": n == chosen, **source_settings(n), "lastCheck": checks.get(n)} for n in SOURCES]
    syncs = sync.history(10)
    out = {
        "generatedAt": _iso(datetime.now(timezone.utc)),
        "selectedSource": chosen,
        "contract": {"version": version, "versions": contract.versions(), "error": contract_error,
                     "tables": [{"name": t.name, "topic": t.topic, "description": t.description, "builtBy": t.built_by,
                                 "key": t.key, "columns": t.columns, "knownIssues": t.known_issues}
                                for t in sorted(contract_tables.values(), key=lambda t: (t.topic, t.name))]},
        "sources": sources,
        "serving": _serving(contract_tables),
        "vectorStore": _vector_store(),
        "syncs": syncs,
        "refresh": _refresh(),
        "connectors": _connectors(),
        "jobs": _jobs(),
        "intake": intake_state(),
        "coverage": _coverage(),
        "versions": _versions(),
    }
    out["graph"] = graph(out)
    return out


def _vector_store() -> dict:
    from procintel.core import vector_index
    return {"backend": vector_index.backend(), "url": vector_index.url() or None}


def graph(o: dict) -> dict:
    """Nodes (id, layer, label, status, detail) and edges (from, to, label, active) for the flow picture."""
    nodes: list[dict] = []
    edges: list[dict] = []

    def node(id_: str, layer: str, label: str, status: str, detail: str = "", **extra) -> None:
        nodes.append({"id": id_, "layer": layer, "label": label, "status": status, "detail": detail, **extra})

    def edge(a: str, b: str, label: str = "", active: bool = True) -> None:
        edges.append({"from": a, "to": b, "label": label, "active": active})

    on = (o.get("intake") or {}).get("on", True)                         # the intake switch: off stops every source
    for c in o["connectors"]:                                            # upstream sources, read by the connectors
        st = "off" if not (c["enabled"] and on) else ("fail" if c["failures"] else ("ok" if c["lastSuccess"] else "unknown"))
        last = (c["lastSuccess"] or {}).get("at")
        node(f"conn:{c['name']}", "upstream", c["name"], st, c["source"] if on else f"paused: intake is off · {c['source']}",
             lastSuccess=last, failures=c["failures"])
        edge(f"conn:{c['name']}", "ingest", c["mode"] if on else "paused", active=c["enabled"] and on)

    r = o["refresh"]                                                     # ingestion into the local store
    node("ingest", "ingestion", "Ingestion and refresh",
         "off" if not on else ("unknown" if not r else ("ok" if r["status"] == "ok" else "fail")),
         ("intake is switched off: nothing is read" if not on else
          f"last refresh {r['finishedAt'] or r['startedAt']}: {r['status']}" if r else "no refresh recorded"))
    edge("ingest", "src:local", "writes tables")

    dbx = next((s for s in o["sources"] if s["name"] == "databricks"), None)   # the lakehouse (target design)
    live = bool(dbx and dbx["configured"])
    node("lakehouse", "ingestion", "Databricks lakehouse", "ok" if live else "planned",
         f"{dbx['schema']} (bronze, silver, gold)" if live else "bronze, silver, gold in Unity Catalog: not connected yet")
    if dbx:
        edge("lakehouse", "src:databricks", "gold tables", active=live)

    for s in o["sources"]:                                               # data sources -> contract
        chk = s.get("lastCheck") or {}
        if not s["configured"]:
            st = "off"
        elif not chk:
            st = "unknown"
        else:
            st = _health(chk.get("ok"), bool((chk.get("counts") or {}).get("known") or (chk.get("counts") or {}).get("warn")))
        c = chk.get("counts") or {}
        detail = (f"{c.get('pass', 0)} pass, {c.get('fail', 0)} fail, {c.get('known', 0)} known" if c
                  else (chk.get("error") or ("not configured" if not s["configured"] else "not checked yet")))
        node(f"src:{s['name']}", "source", s["name"], st, detail, selected=s["selected"], checkedAt=chk.get("checkedAt"))
        edge(f"src:{s['name']}", "contract", "checked", active=s["configured"] and on)

    cv = o["contract"]
    node("contract", "contract", f"Serving contract {cv['version']}", "fail" if cv["error"] else "ok",
         cv["error"] or f"{len(cv['tables'])} tables")
    edge("contract", "sync", "passes")

    last = o["syncs"][0] if o["syncs"] else None
    node("sync", "sync", "Sync", "unknown" if not last else
         {"applied": "ok", "dry-run": "ok", "running": "running", "refused": "warn"}.get(last["status"], "fail"),
         f"last: {last['status']} from {last['source']} at {last['started_at']}" if last else "no sync run yet")
    edge("sync", "serving", "check, copy, swap" if on else "paused", active=on)
    edge("src:local", "serving", "is the store", active=o["selectedSource"] == "local")

    sv = o["serving"]
    node("serving", "serving", f"Serving store ({sv['backend']})", "fail" if sv.get("error") else "ok",
         sv.get("error") or f"{sv.get('tables')} tables, {sv.get('rows')} rows")
    v = o.get("versions") or {}
    node("versions", "serving", "Kept versions", "ok" if v else "unknown",
         ", ".join(f"{t}: {x['versions']} versions" for t, x in v.items()) or "no history yet")
    edge("serving", "versions", "every change")
    cov = o.get("coverage")
    node("coverage", "serving", "Coverage report", "ok" if cov else "unknown",
         f"{len(cov['gaps'])} named gaps, built {cov['builtAt']}" if cov else "not built yet")
    edge("serving", "coverage", "measured")
    vs = o["vectorStore"]
    node("vectors", "serving", f"Vector store ({vs['backend']})", "ok", vs["url"] or "in memory, built from the store")
    edge("serving", "vectors", "embeddings")
    node("api", "consumers", "Backend API", "ok", "Assess, Ask, Plan, models")
    edge("serving", "api", "SQL")
    edge("vectors", "api", "search")
    node("consumer-ui", "consumers", "Consumer UI", "planned", "separate app, reads the API")
    edge("api", "consumer-ui", "HTTP")
    return {"layers": ["upstream", "ingestion", "source", "contract", "sync", "serving", "consumers"],   # lakehouse: beside ingestion
            "nodes": nodes, "edges": edges}
