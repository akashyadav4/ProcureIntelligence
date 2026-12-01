"""Uploads (procintel.intake): add a file, then follow it through extraction, classification and linking.

Planners upload and see their own files; a completion report a planner uploads waits for an admin to add it to the
evidence everyone searches (approve). Admins see every upload and remove any; a planner removes their own."""
from __future__ import annotations

from fastapi import APIRouter, BackgroundTasks, Depends, Path, Query, Request, UploadFile
from fastapi.responses import JSONResponse

from procintel.api import security
from procintel.auth import has_role, service
from procintel.core import intake as intake_switch   # the switch; procintel.intake is the upload package
from procintel.intake import extract, process, store

router = APIRouter()


def _who(request: Request) -> tuple[str | None, bool]:
    """(pseudonym of the caller, whether they are an admin)."""
    user = getattr(request.state, "user", None)
    return (service.pseudonym(user["username"]) if user else None), bool(user and has_role(user["role"], "admin"))


def _mine(up: dict | None, request: Request) -> dict | None:
    """The upload if the caller may see it (their own, or any for an admin), else None (reported as not found)."""
    who, admin = _who(request)
    return up if up and (admin or (who and up["uploaded_by"] == who)) else None


@router.post("/intake/uploads",
    summary="Upload a document for processing",
    description="""Uploads a report or other document and starts processing it in the background (reading, classifying, linking to projects).

Returns the new upload record (status `received`); poll the single-upload call to follow it.

**Who:** planner (the bearer token works). A completion report from a planner waits for admin approval.

**Inputs:** a multipart form with one part named `file`: docx, htm, html, md, pdf or txt, up to 50 MB.

**Errors:** 409 intake is switched off; 400 unsupported type or empty file; 413 larger than 50 MB.

Full guide: docs/api/intake.md""",
    responses={409: {"description": "Data intake is switched off by an admin."}, 400: {"description": "Unsupported file type, or the file is empty."}, 413: {"description": "The file is larger than 50 MB."}},
)
async def post_upload(file: UploadFile, request: Request, background: BackgroundTasks) -> dict:
    if not intake_switch.is_on():
        return JSONResponse({"error": intake_switch.message("the upload")}, status_code=409)
    fmt = extract.format_of(file.filename or "")
    if fmt is None:
        return JSONResponse({"error": f"unsupported file type; accepted: {', '.join(sorted(extract.READERS))}"},
                            status_code=400)
    content = await file.read(extract.MAX_BYTES + 1)
    if len(content) > extract.MAX_BYTES:
        return JSONResponse({"error": f"the file is larger than {extract.MAX_BYTES // 2**20} MB"}, status_code=413)
    if not content:
        return JSONResponse({"error": "the file is empty"}, status_code=400)
    who, admin = _who(request)
    up = store.save(file.filename, content, fmt, who)
    if up["status"] == "received":   # seconds: extraction, classification, linking
        background.add_task(process.run, up["upload_id"], trusted=admin)
    return up


@router.get("/intake/uploads",
    summary="List my uploads",
    description="""Lists uploads, newest first.

Returns `uploads`, `formats` (accepted types), `maxMb` and `all` (true for an admin, whose list holds everyone's uploads).

**Who:** planner sees only their own uploads; admin sees every upload.

**Inputs:** `limit` is limited to 1 to 200.

**Errors:** none expected.

Full guide: docs/api/intake.md""",
)
def get_uploads(request: Request, limit: int = Query(50, description="The most uploads to return, 1 to 200 (clamped).")) -> dict:
    who, admin = _who(request)
    rows = store.recent(max(1, min(limit, 200)), uploaded_by=None if admin else (who or "-"))
    return {"uploads": rows, "formats": sorted(extract.READERS), "maxMb": extract.MAX_BYTES // 2**20, "all": admin}


@router.delete("/intake/uploads/{upload_id}",
    summary="Remove an upload",
    description="""Removes the stored file and anything that was added to the evidence from it.

Returns the removed record (status `removed`, with `stages` saying what was deleted).

**Who:** planner removes their own uploads; admin removes any.

**Errors:** 404 for an unknown upload or someone else's (a planner cannot tell the difference).

Full guide: docs/api/intake.md""",
    responses={404: {"description": "No such upload (or it is not yours)."}},
)
def delete_upload(request: Request, upload_id: str = Path(..., description="The upload id from the upload record (`upload_id`).")) -> dict:
    if not _mine(store.get(upload_id), request):
        return JSONResponse({"error": "no such upload"}, status_code=404)
    return process.remove(upload_id)


@router.post("/intake/uploads/{upload_id}/approve", dependencies=[Depends(security.require("admin"))],
    summary="Approve a planner's completion report",
    description="""Adds a planner's waiting completion report (status `awaiting_approval`) to the evidence everyone searches.

Returns the updated upload record.

**Who:** admin.

**Errors:** 403 not an admin; 409 intake is switched off; 400 the upload is not awaiting approval; 404 unknown upload.

Full guide: docs/api/intake.md""",
    responses={403: {"description": "This needs the admin role."}, 409: {"description": "Data intake is switched off by an admin."}, 400: {"description": "The upload is not awaiting approval."}, 404: {"description": "No such upload."}},
)
def approve_upload(upload_id: str = Path(..., description="The id of the upload that awaits approval.")) -> dict:
    if not intake_switch.is_on():
        return JSONResponse({"error": intake_switch.message("approving an upload")}, status_code=409)
    try:
        up = process.approve(upload_id)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return up if up else JSONResponse({"error": "no such upload"}, status_code=404)


@router.get("/intake/uploads/{upload_id}",
    summary="Show one upload and its progress",
    description="""Returns one upload record: `status`, `stages` (each step with what it found), `doc_type`, `links` to projects and countries, and `error` if it failed.

**Who:** planner sees their own uploads; admin sees any.

**Errors:** 404 for an unknown upload or someone else's (a planner cannot tell the difference).

Full guide: docs/api/intake.md""",
    responses={404: {"description": "No such upload (or it is not yours)."}},
)
def get_upload(request: Request, upload_id: str = Path(..., description="The upload id from the upload record (`upload_id`).")) -> dict:
    up = _mine(store.get(upload_id), request)
    return up if up else JSONResponse({"error": "no such upload"}, status_code=404)
