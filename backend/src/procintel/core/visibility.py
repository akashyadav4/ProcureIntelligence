"""Dev mode: limits which projects the API shows, per role.

An admin switches it on in Settings ("Data scope"): a list of project ids and the roles that are limited. A limited caller sees only
those projects: their documents, passages, notices, packages and awards, and the countries those projects are in. Everything the API
derives from the database (search, dashboard, assessments, answers) is then built from that part only.

How it is enforced, in one place. Every read of the main database goes through core.db.connect. While a scope is active (set per
request by the role check in api.security) connect() puts a temporary view in front of each table that carries project data, with the
same name and columns but only the rows of the chosen projects. Code that reads `documents` or `notice_m` needs no change and cannot
reach the other rows. The views are temporary and live in memory: the stored data is not touched, jobs and the intake keep the whole
database, and it works the same on DuckDB files and on Postgres. What the intake downloads is limited to the same projects
(core/scope.py), without removing anything.

Not limited: tables that hold no project data (exchange rates, firm and supplier names, text vectors) and the other databases (accounts,
jobs, feedback, conversations). A scope that is on but has no project id is not applied (the setting says so).

    PROCINTEL_SCOPE_MODE      "on" to apply the scope
    PROCINTEL_SCOPE_PROJECTS  project ids, separated by commas or spaces, e.g. P124639,P167817
    PROCINTEL_SCOPE_ROLES     roles that are limited (default planner); an admin is limited only when listed
"""
from __future__ import annotations

import contextlib
import contextvars
import os
import re

MODE_ENV = "PROCINTEL_SCOPE_MODE"
PROJECTS_ENV = "PROCINTEL_SCOPE_PROJECTS"
ROLES_ENV = "PROCINTEL_SCOPE_ROLES"
ROLES = ("planner", "admin")      # procintel.auth.ROLES, repeated so this module imports nothing of the app
DEFAULT_ROLES = ("planner",)
PROJECT_ID = re.compile(r"P\d{6}")

# table -> how its rows belong to a project
BY_PROJECT = ("projects", "project", "notices", "notices_history", "notice_m", "documents", "documents_history", "document_project",
              "package", "contract_award", "project_evidence", "project_place")   # has project_id
BY_DOCUMENT = ("chunk", "doc_figure", "doc_figure_read", "doc_lang", "doc_table", "doc_table_read", "document_m", "procurement_check",
               "rating_check")                                                    # has doc_id
BY_CHUNK = ("chunk_lang", "chunk_problem", "chunk_tag", "chunk_vec")              # has chunk_id (a passage of a document)
BY_PACKAGE = ("award_supplier", "package_icr_link", "package_vec")                # has package_id
BY_COUNTRY = ("country", "cpia", "wgi")                                           # has country_code: the countries of the projects

_active: contextvars.ContextVar[frozenset[str] | None] = contextvars.ContextVar("procintel_scope", default=None)


def parse_projects(text) -> list[str]:
    """Project ids from a comma or space separated text (or a list), upper-cased, without repeats, in the order given."""
    parts = re.split(r"[,\s;]+", text) if isinstance(text, str) else list(text or [])
    out: list[str] = []
    for p in parts:
        p = str(p).strip().upper()
        if p and p not in out:
            out.append(p)
    return out


def check_projects(text) -> list[str]:
    """parse_projects, refusing anything that is not a project id (an id is written into the views, so it must be exactly P and six digits)."""
    ids = parse_projects(text)
    bad = [p for p in ids if not PROJECT_ID.fullmatch(p)]
    if bad:
        raise ValueError(f"not a project id: {', '.join(bad[:3])} (a project id is P and six digits, e.g. P124639)")
    return ids


def check_roles(text) -> list[str]:
    parts = [p.strip().lower() for p in re.split(r"[,\s;]+", text or "") if p.strip()] if isinstance(text, str) else list(text or [])
    bad = [p for p in parts if p not in ROLES]
    if bad:
        raise ValueError(f"not a role: {', '.join(bad)} (roles are {', '.join(ROLES)})")
    return parts


def projects() -> frozenset[str]:
    return frozenset(p for p in parse_projects(os.environ.get(PROJECTS_ENV, "")) if PROJECT_ID.fullmatch(p))


def roles() -> frozenset[str]:
    try:
        parts = check_roles(os.environ.get(ROLES_ENV, ""))
    except ValueError:
        parts = []
    return frozenset(parts or DEFAULT_ROLES)


def mode_on() -> bool:
    return os.environ.get(MODE_ENV, "").strip().lower() == "on"


def enabled() -> bool:
    return mode_on() and bool(projects())


def limit_for(role: str | None) -> frozenset[str] | None:
    """The projects a caller with this role may see, or None for no limit."""
    return projects() if enabled() and role in roles() else None


def status() -> str:
    if not mode_on():
        return "Off: every role sees all projects."
    if not projects():
        return "On, but no project is chosen, so nothing is limited yet."
    ids = ", ".join(sorted(projects()))
    return f"On: {', '.join(sorted(roles()))} see only {ids}."


def active() -> frozenset[str] | None:
    """The projects the current request is limited to, or None."""
    return _active.get()


def bind(role: str | None) -> frozenset[str] | None:
    """Limit the rest of this request (and the work it starts in a thread) by the caller's role. Called by the role check."""
    limit = limit_for(role)
    _active.set(limit)
    return limit


@contextlib.contextmanager
def use(scope: frozenset[str] | None):
    """Run a block under a scope (building the data of a limited caller, tests)."""
    token = _active.set(frozenset(scope) if scope is not None else None)
    try:
        yield
    finally:
        _active.reset(token)


def _predicates(q, have: set[str], ids: frozenset[str]) -> dict[str, str]:
    """table -> the WHERE of its view. q(name) is the fully qualified name of a base table, so a view never reads itself."""
    lit = ", ".join(f"'{p}'" for p in sorted(ids))        # ids are checked: P and six digits
    in_project = f"project_id IN ({lit})"
    docs = f"(SELECT doc_id FROM {q('documents')} WHERE {in_project})"
    chunks = f"(SELECT chunk_id FROM {q('chunk')} WHERE doc_id IN {docs})"
    packages = f"(SELECT package_id FROM {q('package')} WHERE {in_project})"
    home = "projects" if "projects" in have else "project"
    countries = f"(SELECT country_code FROM {q(home)} WHERE {in_project})"
    where: dict[str, str] = {}
    where.update({t: in_project for t in BY_PROJECT})
    where.update({t: f"doc_id IN {docs}" for t in BY_DOCUMENT})
    where.update({t: f"chunk_id IN {chunks}" for t in BY_CHUNK})
    where.update({t: f"package_id IN {packages}" for t in BY_PACKAGE})
    where.update({t: f"country_code IN {countries}" for t in BY_COUNTRY})
    return where


def apply(con, ids: frozenset[str]) -> None:
    """Shadow the project tables of this connection with temporary views limited to ids. A table that does not exist (an older
    database) is skipped. Raises when a view cannot be made: a limited caller never falls back to the whole data."""
    catalog, schema = con.execute("SELECT current_database(), current_schema()").fetchone()
    have = {t for (t,) in con.execute("SELECT table_name FROM duckdb_tables() WHERE database_name = ? AND schema_name = ?",
                                      [catalog, schema]).fetchall()}
    if not ({"projects", "project"} & have and "documents" in have):
        return                                           # no data yet: nothing to limit
    q = lambda name: f'"{catalog}"."{schema}"."{name}"'  # noqa: E731
    for table, where in _predicates(q, have, ids).items():
        if table in have:
            con.execute(f'CREATE OR REPLACE TEMP VIEW "{table}" AS SELECT * FROM {q(table)} WHERE {where}')
