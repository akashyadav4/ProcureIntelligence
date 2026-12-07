"""Is this deployment configured? Reads the settings, says what is missing for the hosting profile you chose, and (unless --offline) tests
each connection. Nothing is changed and no secret is printed.

    python -m procintel.core.doctor --profile azure            # hosting: local | compose | azure
    python -m procintel.core.doctor --profile azure --offline  # settings only, no network
    python -m procintel.core.doctor --json                     # for a script or a pipeline; the exit code is 1 when anything fails

The hosting profile says which settings a deployment must have (azure: Postgres, a vector service, shared files, external workers, public-facing
safety). The data source is the other axis: PROCINTEL_DATA_SOURCE=databricks adds the Databricks settings. Profiles are documented in
docs/deployment.md, with a settings file for each in deploy/profiles/.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass

from procintel.core import db, paths, vector_index

OK, WARN, FAIL, SKIP = "ok", "warn", "fail", "skip"
PROFILES = ("local", "compose", "azure")
HOSTED = ("compose", "azure")
MODEL_ROLES = (("answer model", "PROCINTEL_LLM", True), ("embeddings", "PROCINTEL_EMBED", False), ("decision model", "PROCINTEL_DECIDE", False),
               ("judge model", "PROCINTEL_JUDGE", False), ("background model", "PROCINTEL_BATCH", False))
TIMEOUT = 6


@dataclass
class Check:
    name: str
    status: str
    detail: str
    hint: str = ""


def env(name: str) -> str:
    return os.environ.get(name, "").strip()


def mask(url: str) -> str:
    """A URL for display with any password removed (postgresql://user:pw@host/db -> postgresql://user:***@host/db)."""
    if "@" in url and "://" in url:
        scheme, rest = url.split("://", 1)
        cred, host = rest.rsplit("@", 1)
        return f"{scheme}://{cred.split(':')[0]}:***@{host}"
    return url


def _get(url: str, headers: dict | None = None) -> tuple[int | None, str]:
    """(status, detail) of a GET; None when it could not connect."""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers or {}), timeout=TIMEOUT) as r:
            return r.status, ""
    except urllib.error.HTTPError as e:
        return e.code, ""
    except Exception as e:   # noqa: BLE001 - the failure is the result
        return None, type(e).__name__


# --- the checks -----------------------------------------------------------------------------------------------------------------

def check_database(profile: str, offline: bool) -> list[Check]:
    if db.backend() == "postgres":
        if offline:
            return [Check("database", SKIP, f"Postgres {mask(db.url())}: not tested offline")]
        try:
            con = db.connect(paths.DB_PATH, read_only=True)
            con.execute("SELECT 1").fetchone()
            con.close()
            return [Check("database", OK, f"Postgres {mask(db.url())} answers")]
        except Exception as e:   # noqa: BLE001
            return [Check("database", FAIL, f"Postgres {mask(db.url())}: {type(e).__name__}: {str(e)[:120]}",
                          "check the host, the password, sslmode=require for Azure, and the firewall; install the DuckDB postgres extension: python -m procintel.core.db install")]
    out = [Check("database", OK if paths.DATA_DIR.exists() else FAIL, f"DuckDB files in {paths.DATA_DIR}",
                 "" if paths.DATA_DIR.exists() else "PROCINTEL_DATA_DIR does not exist")]
    if profile in HOSTED:
        out.append(Check("database engine", FAIL, "DuckDB files allow one writer, so more than one API or worker process cannot write",
                         "set PROCINTEL_DB_URL=postgresql://... (the same SQL runs; accounts, jobs and feedback become schemas in it)"))
    elif not (paths.DB_PATH.exists()):
        out.append(Check("main database", WARN, f"{paths.DB_PATH.name} not found in the data folder", "restore or copy the data folder, or load data with a sync"))
    return out


def check_vectors(profile: str, offline: bool) -> list[Check]:
    if not vector_index.url():
        status = FAIL if profile in HOSTED else OK
        return [Check("vector store", status, "in memory: every API process loads its own copy of the vectors",
                      "set PROCINTEL_VECTOR_URL (Qdrant)" if status == FAIL else "")]
    if offline:
        return [Check("vector store", SKIP, f"Qdrant {vector_index.url()}: not tested offline")]
    keyed = bool(vector_index.api_key())
    try:
        code, why = vector_index.request("GET", "/collections", timeout=TIMEOUT).status_code, ""
    except Exception as e:   # noqa: BLE001 - the helper masks the key in the message
        code, why = None, type(e).__name__
    if code == 200:
        out = [Check("vector store", OK, f"Qdrant {vector_index.url()} answers" + (" (API key accepted)" if keyed else ""))]
        if not keyed and profile == "azure":
            out.append(Check("vector store key", WARN, "no PROCINTEL_VECTOR_API_KEY: Qdrant accepts anyone who can reach it", "fine only on a private network; set the key and QDRANT__SERVICE__API_KEY otherwise"))
        return out
    return [Check("vector store", FAIL, f"Qdrant {vector_index.url()}: {code or why}",
                  "the key is missing or wrong (401/403): set PROCINTEL_VECTOR_API_KEY" if code in (401, 403) else "check the address and that the service is up")]


def check_files(profile: str, offline: bool) -> list[Check]:
    blob = env("PROCINTEL_BLOB_URL")
    if not blob:
        status = WARN if profile in HOSTED else OK
        return [Check("files", status, f"uploads and the web cache are in the data folder {paths.DATA_DIR}",
                      "with more than one replica every replica needs the same folder (a shared volume) or an object store: PROCINTEL_BLOB_URL=s3://bucket/prefix" if status == WARN else "")]
    if blob.startswith("s3://"):
        if offline:
            return [Check("files", SKIP, f"object store {blob}: not tested offline")]
        try:
            from procintel.core import blob as blobs
            blobs.store().get("doctor/probe")          # a read of a key that does not exist: None when the store is reachable
            return [Check("files", OK, f"object store {blob} answers")]
        except Exception as e:   # noqa: BLE001
            return [Check("files", FAIL, f"object store {blob}: {type(e).__name__}", "check the bucket, PROCINTEL_S3_ENDPOINT and the AWS_* credentials")]
    if blob.startswith("azure://"):
        if offline:
            return [Check("files", SKIP, f"Azure Blob {blob}: not tested offline")]
        try:
            from procintel.core import blob as blobs
            blobs.store()                         # opens the store and checks that the container exists (read-only)
            return [Check("files", OK, f"Azure Blob {blob} answers")]
        except Exception as e:   # noqa: BLE001
            return [Check("files", FAIL, f"Azure Blob {blob}: {type(e).__name__}: {str(e)[:100]}",
                          "check the account and container, and that the app's managed identity has Storage Blob Data Contributor (or set AZURE_STORAGE_CONNECTION_STRING for a test)")]
    return [Check("files", FAIL, f"PROCINTEL_BLOB_URL={blob!r}", "it must be empty, s3://bucket/prefix or azure://account/container[/prefix]")]


def _has_key(prefix: str, model: str) -> bool:
    from procintel.core import provider_keys
    if env(f"{prefix}_API_KEY"):
        return True
    try:
        return bool(provider_keys.get(provider_keys.provider_of(model, env(f"{prefix}_API_BASE") or None)))
    except Exception:   # noqa: BLE001
        return False


def check_models(profile: str, offline: bool) -> list[Check]:
    from procintel.core import gateway
    if gateway.active():   # the models come from the company gateway (.env), not from the admin page
        gone = gateway.missing()
        return [Check("company gateway", FAIL if gone else OK, gateway.status_text(),
                      "set " + ", ".join(gone) + " in .env" if gone else "")]
    out = []
    for label, prefix, required in MODEL_ROLES:
        model, base = env(f"{prefix}_MODEL"), env(f"{prefix}_API_BASE")
        if not model and not base:
            need = required and profile in HOSTED          # locally the backend works without models: search is keyword-only
            out.append(Check(label, FAIL if need else WARN if prefix in ("PROCINTEL_LLM", "PROCINTEL_EMBED") else OK,
                             "not set" + ("" if need else {"PROCINTEL_LLM": " (optional locally: answers need a model)", "PROCINTEL_EMBED": " (optional: without it search is keyword-only)"}.get(prefix, " (optional)")),
                             f"set {prefix}_MODEL (and {prefix}_API_BASE for a server you run)" if need else ""))
            continue
        shown = f"{model or '(by address)'}" + (f" at {base}" if base else " (hosted provider)")
        if profile in HOSTED and ("localhost" in base or "127.0.0.1" in base or "host.docker.internal" in base) and profile == "azure":
            out.append(Check(label, FAIL, f"{shown}: a local address cannot be reached from Azure", f"point {prefix}_API_BASE at a model server or a hosted model"))
            continue
        if not base and not _has_key(prefix, model):
            out.append(Check(label, FAIL, f"{shown}: no API key", f"set {prefix}_API_KEY, or save the provider's key on the Settings page"))
            continue
        if base and not offline:
            code, why = _get(base.rstrip("/") + "/models", {"Authorization": f"Bearer {env(prefix + '_API_KEY')}"} if env(prefix + "_API_KEY") else None)
            out.append(Check(label, OK if code and code < 500 else WARN, f"{shown}: " + (f"answers ({code})" if code else f"no answer ({why})"),
                             "" if code else "start the model server, or this role is off"))
        else:
            out.append(Check(label, OK if base is None or not base else SKIP, shown + (": not tested offline" if base else "")))
    return out


def check_data_source(offline: bool) -> list[Check]:
    from procintel import datasource
    name = datasource.selected()
    if name not in datasource.SOURCES:
        return [Check("data source", FAIL, f"PROCINTEL_DATA_SOURCE={name!r} is unknown", f"one of: {', '.join(sorted(datasource.SOURCES))}")]
    if name != "databricks":
        return [Check("data source", OK, name)]
    missing = [n for n in ("PROCINTEL_DATABRICKS_HOST", "PROCINTEL_DATABRICKS_SCHEMA") if not env(n)]
    token_var = env("PROCINTEL_DATABRICKS_TOKEN") or "PROCINTEL_DATABRICKS"
    if not env(token_var):
        missing.append(f"{token_var} (the access token: PROCINTEL_DATABRICKS_TOKEN holds the NAME of the variable that has it)")
    if missing:
        return [Check("data source", FAIL, "Databricks: missing " + "; ".join(missing), "see docs/deployment.md, Databricks")]
    if offline:
        return [Check("data source", SKIP, f"Databricks {env('PROCINTEL_DATABRICKS_HOST')} / {env('PROCINTEL_DATABRICKS_SCHEMA')}: not tested offline")]
    try:
        from procintel.datasource import status
        res = status.check_source("databricks")
        ok = bool(res.get("ok", res.get("status") == "ok"))
        return [Check("data source", OK if ok else FAIL, "Databricks " + ("answers and meets the serving contract" if ok else f"check failed: {str(res)[:160]}"),
                      "" if ok else "see the check result on the Data page")]
    except Exception as e:   # noqa: BLE001
        return [Check("data source", FAIL, f"Databricks: {type(e).__name__}: {str(e)[:120]}", "check the workspace address, the token and the warehouse")]


def check_workers(profile: str) -> list[Check]:
    mode = env("PROCINTEL_JOBS") or "1"
    if profile in HOSTED and mode != "external":
        return [Check("background jobs", FAIL if profile == "azure" else WARN, f"PROCINTEL_JOBS={mode!r}: jobs run inside the API process",
                      "set PROCINTEL_JOBS=external and run workers: python -m procintel.jobs.worker (so the API stays quick and jobs are not repeated per replica)")]
    return [Check("background jobs", OK, f"PROCINTEL_JOBS={mode}")]


def check_security(profile: str, offline: bool = True) -> list[Check]:
    out = []
    auth = env("PROCINTEL_AUTH") or "local"
    out.append(Check("sign-in", FAIL if auth == "off" and profile in HOSTED else OK if auth != "off" else WARN, f"PROCINTEL_AUTH={auth}",
                     "sign-in off makes every caller an admin: never on a reachable server" if auth == "off" and profile in HOSTED else ""))
    if profile in HOSTED:
        out.append(Check("public docs", OK if env("PROCINTEL_DOCS").lower() == "off" else WARN, f"PROCINTEL_DOCS={env('PROCINTEL_DOCS') or 'on (default)'}",
                         "set PROCINTEL_DOCS=off on a server reachable from the internet (admins still see the API page)" if env("PROCINTEL_DOCS").lower() != "off" else ""))
        out.append(Check("session cookie", FAIL if env("PROCINTEL_COOKIE_SECURE") == "0" else OK, "Secure" if env("PROCINTEL_COOKIE_SECURE") != "0" else "PROCINTEL_COOKIE_SECURE=0",
                         "keep the cookie Secure behind HTTPS" if env("PROCINTEL_COOKIE_SECURE") == "0" else ""))
    token = env("PROCINTEL_API_TOKEN")
    if token:
        out.append(Check("shared token", OK if len(token) >= 24 else FAIL, f"set, {len(token)} characters" if len(token) >= 24 else f"set but only {len(token)} characters: it is ignored",
                         "" if len(token) >= 24 else "use at least 24 characters: python -c \"import secrets; print(secrets.token_urlsafe(32))\""))
    out += check_oidc(offline)
    if (m := env("PROCINTEL_METRICS_TOKEN")):
        out.append(Check("metrics token", OK if len(m) >= 24 else FAIL, f"set, {len(m)} characters" if len(m) >= 24 else f"set but only {len(m)} characters: it is ignored",
                         "" if len(m) >= 24 else "use at least 24 characters"))
    if profile in HOSTED and not env("PROCINTEL_ADMIN_USER") and not (paths.AUTH_DB.exists() or db.backend() == "postgres"):
        out.append(Check("first admin", WARN, "PROCINTEL_ADMIN_USER / _PASSWORD not set and no accounts file found", "set them for the first start (they create the first admin when there are no accounts)"))
    return out


def check_oidc(offline: bool) -> list[Check]:
    issuer, audience = env("PROCINTEL_OIDC_ISSUER"), env("PROCINTEL_OIDC_AUDIENCE")
    if not issuer and not audience:
        return [Check("Microsoft sign-in", OK, "off (local accounts and the shared token only)")]
    missing = [n for n, v in (("PROCINTEL_OIDC_ISSUER", issuer), ("PROCINTEL_OIDC_AUDIENCE", audience)) if not v]
    if missing:
        return [Check("Microsoft sign-in", FAIL, "half configured: missing " + ", ".join(missing), "both the issuer and the audience are needed, or neither")]
    if offline:
        return [Check("Microsoft sign-in", SKIP, f"issuer {issuer}, audience {audience}: keys not fetched offline")]
    try:
        from procintel.auth import oidc
        oidc.clear_keys()
        oidc._fetch()
        return [Check("Microsoft sign-in", OK, f"issuer {issuer}: {len(oidc._keys)} signing key(s) fetched; roles from the '{env('PROCINTEL_OIDC_ROLE_CLAIM') or 'roles'}' claim")]
    except Exception as e:   # noqa: BLE001
        return [Check("Microsoft sign-in", FAIL, f"could not fetch the signing keys: {type(e).__name__}", "check PROCINTEL_OIDC_ISSUER (or PROCINTEL_OIDC_JWKS_URL) and that the server can reach it")]


def run(profile: str, offline: bool) -> list[Check]:
    checks = [*check_database(profile, offline), *check_vectors(profile, offline), *check_files(profile, offline), *check_models(profile, offline),
              *check_data_source(offline), *check_workers(profile), *check_security(profile, offline)]
    return checks


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m procintel.core.doctor", description=__doc__.split("\n\n")[0])
    ap.add_argument("--profile", choices=PROFILES, default="local", help="the hosting profile (default local)")
    ap.add_argument("--offline", action="store_true", help="check the settings only; make no network call")
    ap.add_argument("--json", action="store_true", help="print JSON")
    args = ap.parse_args(argv)
    checks = run(args.profile, args.offline)
    failed = [c for c in checks if c.status == FAIL]
    if args.json:
        print(json.dumps({"profile": args.profile, "ok": not failed, "checks": [asdict(c) for c in checks]}, indent=2))
    else:
        mark = {OK: " OK ", WARN: "WARN", FAIL: "FAIL", SKIP: "skip"}
        print(f"procintel doctor: profile {args.profile}" + (" (offline)" if args.offline else ""))
        for c in checks:
            print(f"[{mark[c.status]}] {c.name}: {c.detail}" + (f"\n        -> {c.hint}" if c.hint and c.status != OK else ""))
        print(f"{len(checks)} checks, {len(failed)} failed, {sum(c.status == WARN for c in checks)} warnings")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
