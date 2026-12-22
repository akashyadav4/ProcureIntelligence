"""HTTP API for the web app.

    uvicorn procintel.api.app:app --port 8000        (with PYTHONPATH=src)
    then run the web app with API_URL=http://localhost:8000

Built from parts: state.py (data loaded from the database), background.py (background jobs), access.py (who may call
administrative endpoints), schemas.py (request and response models), routes/ (one module per endpoint group).
PROCINTEL_CORS_ORIGINS lists the browser origins allowed to call the API directly (the web app's own server forwards
calls, so the default only covers local development).
"""
from __future__ import annotations

import os
import time
from contextlib import asynccontextmanager

import duckdb
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from procintel.api import background, config, metrics, model_keys, model_profiles, security, tags
from procintel.core import shared_state
from procintel.api.routes import ROUTERS
from procintel.api.state import NoDataYet, state
from procintel.auth import service
from procintel.auth import store as auth_store

CORS_DEFAULT = "http://localhost:3100,http://127.0.0.1:3100"
QUIET_PATHS = {("GET", "/health"), ("GET", "/jobs"), ("GET", "/auth/me")}  # do not postpone background jobs (paths without the version prefix)
API_VERSION = "1"                      # the major version: the URL prefix /v1 and the X-API-Version header
API_RELEASE = "1.10.0"                  # the full version shown in the API description; its first number is API_VERSION. Bump it with docs/api/CHANGELOG.md
VERSION_PREFIX = f"/v{API_VERSION}"
NOT_VERSIONED = {"/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"}   # FastAPI's own pages: no version, not deprecated
POLL_HEADER = "x-procintel-poll"   # "1" on a page's automatic re-check (an open plan page): not a person using the app


@asynccontextmanager
async def lifespan(_: FastAPI):
    model_keys.load()  # API keys set on the Settings page (data/model_keys.json), over those from the environment
    for key, err in config.load_saved().items():  # saved settings from the configuration page
        print(f"config: saved value for {key} ignored: {err}")
    model_profiles.migrate()  # once: model profiles from the general ones, a page key moved to its provider
    shared_state.register_defaults()  # from now on notice settings and model keys another replica saves (core/shared_state.py)
    if service.mode() == "local" and (n := auth_store.drop_retired_roles()):
        print(f"auth: {n} reviewer account(s) are planners now (the reviewer role was dropped)")
    if admin := service.ensure_first_admin():  # no accounts yet: the admin named in the environment
        print(f"auth: created the first admin account {admin!r}")
    try:
        state()  # build the index before the first request rather than during it
    except NoDataYet as e:   # a new install: the API starts, and answers 503 for what needs data until the first build
        print(f"data: {e}")
    background.start()
    yield
    background.stop()


def operation_id(route) -> str:
    """A readable name for an operation (it shows in Swagger and becomes the method name in a generated client), unique across the API:
    the group and the handler, e.g. conversations_get_conversation."""
    return f"{route.tags[0]}_{route.name}" if route.tags else route.name


def create_app() -> FastAPI:
    # PROCINTEL_DOCS=off hides /docs and /openapi.json (the route list), for a backend reachable from the internet
    docs = os.environ.get("PROCINTEL_DOCS", "on").strip().lower() != "off"
    api = FastAPI(
        title="PRISM backend API", version=API_RELEASE, lifespan=lifespan,
        description="The PRISM backend: projects, procurement monitoring, assessments, cited answers and the admin "
                    "pipeline. Guide: docs/api/README.md. Every endpoint is under /v1 (the major version): a breaking change "
                    "would be /v2 beside it. The same paths without /v1 still work, marked deprecated by the Deprecation header.",
        openapi_tags=tags.DESCRIPTIONS, generate_unique_id_function=operation_id,
        docs_url="/docs" if docs else None, redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None)
    origins = [o.strip() for o in os.environ.get("PROCINTEL_CORS_ORIGINS", CORS_DEFAULT).split(",") if o.strip()]
    api.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                       allow_headers=["Content-Type", "Authorization"])

    @api.middleware("http")
    async def mark_activity(request: Request, call_next):
        """Every user request postpones background jobs; health checks, the jobs list and a page's automatic re-checks
        (GET with the poll header) do not: an open plan page re-checks its link every 15 s and kept jobs waiting."""
        shared_state.refresh()      # an edit another replica saved (at most every 2 s: core/shared_state.py)
        started = time.perf_counter()
        metrics.begin()
        status = 500
        poll = request.method == "GET" and request.headers.get(POLL_HEADER) == "1"
        path = request.url.path
        versioned = path == VERSION_PREFIX or path.startswith(VERSION_PREFIX + "/")
        bare = path[len(VERSION_PREFIX):] or "/" if versioned else path
        if (request.method, bare) not in QUIET_PATHS and not poll:
            background.touch()
        try:
            response = await call_next(request)
            status = response.status_code
        finally:
            metrics.end(request.method, metrics.template(request), status, time.perf_counter() - started, record=bare != "/metrics")
        response.headers["X-API-Version"] = API_VERSION
        if not versioned and path not in NOT_VERSIONED and response.status_code != 404:
            # the unversioned path is an alias kept for callers that predate /v1: say so, and where to go
            response.headers["Deprecation"] = "true"
            response.headers["Link"] = f'<{VERSION_PREFIX}{path}>; rel="successor-version"'
        return response

    @api.exception_handler(RequestValidationError)
    async def bad_request(_: Request, exc: RequestValidationError) -> JSONResponse:
        # 400 like the mock routes; the client only checks res.ok
        errors = [{"loc": e["loc"], "msg": e["msg"]} for e in exc.errors()]
        return JSONResponse({"error": "invalid request", "detail": errors}, status_code=400)

    def no_data(exc: Exception) -> JSONResponse:
        from procintel.core import intake
        return JSONResponse({"error": "no data yet: switch data intake on (admin portal, Data page) to build it from the World Bank sources",
                             "intakeOn": intake.is_on()}, status_code=503, headers={"Retry-After": "60"})

    @api.exception_handler(NoDataYet)
    async def no_data_yet(_: Request, exc: NoDataYet) -> JSONResponse:
        return no_data(exc)

    async def missing_data(_: Request, exc: Exception) -> JSONResponse:
        # a table that does not exist (Postgres) or a database file that does not exist (DuckDB) on an install with no data yet
        from procintel.core import intake
        if intake.has_data():   # data exists: this is a real fault, not an empty install
            raise exc
        return no_data(exc)

    for kind in (duckdb.CatalogException, duckdb.IOException):
        api.add_exception_handler(kind, missing_data)

    for router, role in ROUTERS:
        deps = [Depends(security.require(role))] if role else []
        api.include_router(router, prefix=VERSION_PREFIX, tags=tags.for_router(router), dependencies=deps)   # the documented paths
        # the same routes without the prefix, for callers that predate /v1 (the admin app, scripts); kept out of the API description
        api.include_router(router, tags=tags.for_router(router), dependencies=deps, include_in_schema=False)
    return api


app = create_app()
