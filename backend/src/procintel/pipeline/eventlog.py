"""The event log for the Event log page: batches newest first, each with its events, the rules they fired, the job
those queued (and its state) and the actions that ran. Filter by entity type ("Notice") or event type
("Notice.changed"); derived events (Data.updated, ...) are shown with their batch but never match a filter on their own.
"""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

from procintel.core import db, paths
from procintel.jobs import store as jobs_store
from procintel.pipeline import store

EVENTS_PER_BATCH = 100
FAILED_READS = 30   # failed source reads shown with the batches
ERRORS = "errors"   # the filter that shows only failed reads and failed jobs (and no batches)
ERRORS_ONLY_LIMIT = 100
# Jobs sit in the same log: these filters show only jobs (and no batches)
JOBS, FAILED_JOBS, REFRESH = "jobs", "failed-jobs", "refresh"
JOB_FILTERS = (JOBS, FAILED_JOBS, REFRESH)
FAILED = "(status = 'failed' OR error IS NOT NULL)"
# Which jobs each filter shows (conditions on the jobs table, built from constants). With no filter: running jobs, jobs with an error and
# full refreshes. A filter by an entity or event type shows no jobs.
JOB_WHERE = {None: "(status = 'running' OR error IS NOT NULL OR kind = 'refresh')", JOBS: "", FAILED_JOBS: FAILED, ERRORS: FAILED,
             REFRESH: "kind = 'refresh'"}
JOBS_SHOWN = 30
GENERIC_REFRESH_ERROR = "refresh failed; see table refresh_log"   # what a refresh job said before it named the failed step


def _iso(t: datetime) -> str:
    return t.isoformat() + "Z"


def _refresh_failure(main_db: Path | None) -> str | None:
    """The error of the last failed refresh, from table refresh_log (it names the step). None when there is none."""
    path = main_db or paths.DB_PATH
    if not path.exists():
        return None
    try:
        con = db.connect(path, read_only=True)
        try:
            row = con.execute("SELECT error FROM refresh_log WHERE status = 'failed' ORDER BY finished_at DESC LIMIT 1").fetchone()
        finally:
            con.close()
    except Exception:  # noqa: BLE001 - no table yet, or the file is busy: the job's own error stands
        return None
    return row[0] if row and row[0] else None


def job_runs(type_filter: str | None, jobs_db: Path | None = None, main_db: Path | None = None) -> list[dict]:
    """The jobs for the log, newest first. A refresh whose own error is the old generic one takes its failed step and error from refresh_log."""
    if type_filter not in JOB_WHERE:
        return []
    out = []
    for j in jobs_store.runs(JOB_WHERE[type_filter], JOBS_SHOWN, jobs_db):
        error = j.get("error")
        if j["kind"] == "refresh" and error and GENERIC_REFRESH_ERROR in error:
            error = _refresh_failure(main_db) or error
        out.append({"job": j["id"], "kind": j["kind"], "status": j["status"], "reason": j.get("reason"),
                    "at": j["started_at"] or j["created_at"], "finishedAt": j["finished_at"], "error": error,
                    "attempts": j.get("attempts"), "progress": j.get("progress")})
    return out


def batches(type_filter: str | None = None, limit: int = 20, before: str | None = None,
            db_path: Path | None = None, jobs_db: Path | None = None, main_db: Path | None = None) -> dict:
    con = store.connect(db_path)
    try:
        only_errors = type_filter == ERRORS
        no_batches = only_errors or type_filter in JOB_FILTERS   # these show failed reads or jobs, and no batches
        where, args = [], []
        if type_filter and not no_batches:
            where.append("(type = ? OR type LIKE ?)")
            args += [type_filter, type_filter + ".%"]
        if before:
            where.append("detected_at < ?")
            args.append(datetime.fromisoformat(before.rstrip("Z")))
        sql = ("SELECT batch_id, max(detected_at) AS last_at FROM event_log"
               + (" WHERE " + " AND ".join(where) if where else "") + " GROUP BY 1 ORDER BY last_at DESC LIMIT ?")
        ids = [] if no_batches else con.execute(sql, args + [limit]).fetchall()
        out = []
        for batch, at in ids:
            counts = dict(con.execute("SELECT type, count(*) FROM event_log WHERE batch_id = ? GROUP BY 1 ORDER BY 1",
                                      [batch]).fetchall())
            ev_sql = "SELECT type, key, changed_fields, detected_at FROM event_log WHERE batch_id = ?"
            ev_args: list = [batch]
            if type_filter:
                ev_sql += " AND (type = ? OR type LIKE ?)"
                ev_args += [type_filter, type_filter + ".%"]
            events = [{"type": t, "key": k, "changed": json.loads(c), "at": _iso(d)} for t, k, c, d in con.execute(
                ev_sql + " ORDER BY detected_at, type, key LIMIT ?", ev_args + [EVENTS_PER_BATCH]).fetchall()]
            firings = [{"rule": r, "events": n, "actions": json.loads(a), "job": j, "at": _iso(f)}
                       for r, n, a, j, f in con.execute("SELECT rule_id, events, actions, job_id, fired_at FROM firing "
                                                        "WHERE batch_id = ? ORDER BY rule_id", [batch]).fetchall()]
            ran = [{"action": a, "outcome": o, "at": _iso(t)} for a, o, t in con.execute(
                "SELECT action, outcome, ran_at FROM action_run WHERE batch_id = ? ORDER BY ran_at", [batch]).fetchall()]
            out.append({"batch": batch, "at": _iso(at), "counts": counts, "events": events, "firings": firings,
                        "actionsRun": ran})
        types = [t for (t,) in con.execute("SELECT DISTINCT type FROM event_log ORDER BY 1").fetchall()]
        # reads that failed leave no events, so they are not in a batch: listed apart, newest first
        entity = type_filter.split(".")[0] if type_filter and not no_batches else None
        failed = [{"entity": e, "at": _iso(t), "message": m} for e, t, m in con.execute(
            "SELECT entity_type, ran_at, error FROM detection WHERE error IS NOT NULL AND error <> '' "
            + ("AND entity_type = ? " if entity else "") + "ORDER BY ran_at DESC LIMIT ?",
            ([entity] if entity else []) + [ERRORS_ONLY_LIMIT if only_errors else FAILED_READS]).fetchall()] \
            if type_filter not in JOB_FILTERS else []
    finally:
        con.close()
    jobs = jobs_store.statuses(sorted({f["job"] for b in out for f in b["firings"] if f["job"]}), jobs_db)
    for b in out:
        for f in b["firings"]:
            f["jobStatus"] = jobs.get(f["job"]) if f["job"] else None
    return {"batches": out, "types": types, "more": len(out) == limit, "failedReads": failed,
            "jobs": job_runs(type_filter or None, jobs_db, main_db)}
