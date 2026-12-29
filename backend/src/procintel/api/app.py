"""HTTP API.

    PYTHONPATH=src uvicorn procintel.api.app:app --port 8000

The API reads only the serving store, which procintel.datasource.sync fills from Databricks.
"""
from __future__ import annotations

import os
from contextlib import asynccontextmanager

import duckdb
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from procintel.api import security
from procintel.api.routes import ROUTERS
from procintel.auth import service
from procintel.core import paths

CORS_DEFAULT = "http://localhost:3100,http://127.0.0.1:3100"


@asynccontextmanager
async def lifespan(_: FastAPI):
    paths.DATA_DIR.mkdir(parents=True, exist_ok=True)
    if admin := service.ensure_first_admin():  # no accounts yet: the admin named in the environment
        print(f"auth: created the first admin account {admin!r}")
    yield


def create_app() -> FastAPI:
    # PROCINTEL_DOCS=off hides /docs and /openapi.json, for a backend reachable from the internet
    docs = os.environ.get("PROCINTEL_DOCS", "on").strip().lower() != "off"
    api = FastAPI(title="PRISM backend API", version="2.0.0", lifespan=lifespan,
                  docs_url="/docs" if docs else None, redoc_url="/redoc" if docs else None,
                  openapi_url="/openapi.json" if docs else None)
    origins = [o.strip() for o in os.environ.get("PROCINTEL_CORS_ORIGINS", CORS_DEFAULT).split(",") if o.strip()]
    api.add_middleware(GZipMiddleware, minimum_size=2000)
    api.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                       allow_headers=["Content-Type", "Authorization", "If-Match"], expose_headers=["ETag"])

    @api.exception_handler(RequestValidationError)
    async def bad_request(_: Request, exc: RequestValidationError) -> JSONResponse:
        errors = [{"loc": e["loc"], "msg": e["msg"]} for e in exc.errors()]
        return JSONResponse({"error": "invalid request", "detail": errors}, status_code=400)

    async def missing_data(_: Request, exc: Exception) -> JSONResponse:
        if paths.DB_PATH.exists():
            if not isinstance(exc, duckdb.CatalogException):   # data exists: this is a real fault, not an empty install
                raise exc
            return JSONResponse({"error": "the local data is older than this backend: sync again (python run.py sample)"},
                                status_code=503)
        return JSONResponse({"error": "no data yet: run the sync (python -m procintel.datasource.sync --apply)"},
                            status_code=503, headers={"Retry-After": "60"})

    for kind in (duckdb.CatalogException, duckdb.IOException):
        api.add_exception_handler(kind, missing_data)

    for router, role in ROUTERS:
        api.include_router(router, prefix="/v1", dependencies=[Depends(security.require(role))] if role else [])
    api.include_router(ROUTERS[0][0], include_in_schema=False)   # /health without the prefix, for container checks
    return api


app = create_app()
