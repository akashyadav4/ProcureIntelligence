"""Source documents and file uploads."""
from __future__ import annotations

from typing import Literal

from fastapi import File, Query, Request, UploadFile
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

from procintel.api.routes.workspace.base import Cursor, Limit, router as make_router, user
from procintel.workspace import documents
from procintel.workspace.errors import Problem
from procintel.workspace.models import Ref, Tags

router = make_router("Documents")


class DocumentUpdate(BaseModel):
    plan_id: Ref | None = None
    tags: Tags | None = None


@router.get("/documents", summary="Source documents", description="**Who:** planner.")
def listing(request: Request, plan_id: str | None = None, tag: str | None = None, q: str | None = Query(None, max_length=200),
            cursor: str | None = Cursor, limit: int = Limit):
    return documents.listing(user(request), plan_id, tag, q, cursor, limit)


@router.get("/documents/{document_id}", summary="One document", description="**Who:** planner.")
def get(request: Request, document_id: str):
    return documents.get(user(request), document_id)


@router.patch("/documents/{document_id}", summary="Link a document to a plan or set tags", description="**Who:** planner.")
def change(request: Request, document_id: str, body: DocumentUpdate):
    return documents.change(user(request), document_id, body.model_dump(exclude_unset=True))


@router.get("/documents/{document_id}/content", summary="Open the file at its publisher", description="**Who:** planner.")
def content(document_id: str, variant: Literal["original", "translated"] = "original"):
    url = documents.row(document_id)["url"] or ""
    if variant == "translated":
        raise Problem(404, "not_found", "No translation is loaded")
    if not url.startswith(("https://", "http://")):
        raise Problem(404, "not_found", "No file is recorded for this document")
    return RedirectResponse(url, status_code=307)


@router.post("/files", status_code=201, summary="Upload a file", description="**Who:** planner.")
def upload(request: Request, file: UploadFile = File(...)):
    return documents.save_file(user(request), file.filename or "", file.file.read(documents.MAX_FILE + 1))
