"""Project media (procintel.intake.media): photos and videos attached to a project or package by planners."""
from __future__ import annotations

import re
from datetime import date

from fastapi import APIRouter, BackgroundTasks, Form, Path, Query, Request, UploadFile
from fastapi.responses import JSONResponse, Response

from procintel.api.routes.intake import _who
from procintel.core import blob, intake
from procintel.intake import media, media_evidence

router = APIRouter()
_ID = re.compile(r"^[0-9a-f]{12}$")
_RANGE = re.compile(r"bytes=(\d*)-(\d*)$")


@router.post("/media",
    summary="Add a photo or video to a project",
    description="""Attaches a photo or video to a project, and optionally to one of its packages. A captioned item also becomes citable evidence.

Returns the media item (`id`, `projectId`, `packageRef`, `kind`, `caption`, `takenOn`, `url`).

**Who:** planner (the bearer token works).

**Inputs:** a multipart form: `file` plus `projectId` (required), `packageRef`, `caption` and `takenOn` (`YYYY-MM-DD`). Images up to 20 MB (gif, jpeg, jpg, png, webp); videos up to 200 MB (mov, mp4, webm).

**Errors:** 409 intake is switched off; 400 unsupported type, unknown project or bad `takenOn`; 413 file over its size limit.

Full guide: docs/api/media.md""",
    responses={409: {"description": "Data intake is switched off by an admin."}, 400: {"description": "Unsupported type, unknown project or bad date."}, 413: {"description": "The file is over its size limit."}},
)
async def post_media(request: Request, background: BackgroundTasks, file: UploadFile,
                     projectId: str = Form(..., description="The project to attach it to, for example `P181295`."),
                     packageRef: str = Form("", description="Optional: a package id in that project."),
                     caption: str = Form("", description="Optional: what the picture or video shows; a caption makes it citable evidence."),
                     takenOn: str = Form("", description="Optional: the date it was taken, `YYYY-MM-DD`.")) -> dict:
    if not intake.is_on():
        return JSONResponse({"error": intake.message("the media upload")}, status_code=409)
    kind = media.type_of(file.filename or "")
    if kind is None:
        return JSONResponse({"error": f"unsupported file type; accepted: {', '.join(sorted(media.TYPES))}"}, status_code=400)
    if not media.known_project(projectId.strip()):
        return JSONResponse({"error": f"unknown project {projectId!r}"}, status_code=400)
    try:
        taken = date.fromisoformat(takenOn) if takenOn else None
    except ValueError:
        return JSONResponse({"error": "takenOn must be a date (YYYY-MM-DD)"}, status_code=400)
    content = await file.read(media.MAX_BYTES[kind[0]] + 1)
    who, _ = _who(request)
    try:
        item = media.save(file.filename, content, projectId.strip(), who, packageRef, caption, taken)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=413 if "larger" in str(e) else 400)
    background.add_task(media_evidence.apply_and_queue)   # a captioned item becomes citable evidence
    return item


@router.get("/media",
    summary="List photos and videos of projects",
    description="""Lists the media attached to one or more projects, newest first.

Returns `items` (`id`, `projectId`, `packageRef`, `kind`, `contentType`, `filename`, `size`, `caption`, `takenOn`, `uploadedBy`, `url`) and `accepted` file types.

**Who:** planner (the bearer token works); every planner sees every project's media.

**Inputs:** `projectIds` is one id or several separated by commas (at most 20 are used).

**Errors:** 400 invalid request when `projectIds` is missing.

Full guide: docs/api/media.md""",
)
def get_media(projectIds: str = Query(..., description="One project id or several separated by commas, for example `P181295,P143689` (at most 20 are used).")) -> dict:
    """Media of one or more projects (comma-separated ids), newest first."""
    ids = [p.strip() for p in projectIds.split(",") if p.strip()][:20]
    return {"items": media.list_for(ids), "accepted": sorted(media.TYPES)}


@router.get("/media/{media_id}/file",
    summary="Download a photo or video file",
    description="""Returns the image or video itself with its content type.

Byte ranges work (answer 206), so a video can be played and sought.

**Who:** planner (the bearer token works).

**Inputs:** `media_id` is the 12-character id from the media list.

**Errors:** 404 for an unknown or malformed id; 416 for a byte range past the end of the file.

Full guide: docs/api/media.md""",
    responses={404: {"description": "No such media."}, 416: {"description": "The requested byte range is past the end of the file."}},
)
def get_media_file(request: Request, media_id: str = Path(..., description="The media id: 12 hexadecimal characters, from the media list.")) -> Response:
    """The file itself; answers byte ranges so a video can be played and sought."""
    found = media.path_of(media_id) if _ID.match(media_id) else None
    data = blob.store().get(found[0]) if found else None
    if data is None:
        return JSONResponse({"error": "no such media"}, status_code=404)
    headers = {"Accept-Ranges": "bytes", "Cache-Control": "private, max-age=86400"}
    m = _RANGE.match(request.headers.get("range", ""))
    if m and (m.group(1) or m.group(2)):
        n = len(data)
        start, end = (int(m.group(1)), int(m.group(2) or n - 1)) if m.group(1) else (n - int(m.group(2)), n - 1)
        if start >= n or start > end:
            return Response(status_code=416, headers={"Content-Range": f"bytes */{n}"})
        end = min(end, n - 1)
        return Response(data[start:end + 1], status_code=206, media_type=found[1],
                        headers=headers | {"Content-Range": f"bytes {start}-{end}/{n}"})
    return Response(data, media_type=found[1], headers=headers)


@router.delete("/media/{media_id}",
    summary="Remove a photo or video",
    description="""Removes a media item, and with it any evidence made from its caption.

Returns `{"removed": "<id>"}`.

**Who:** the uploader, or an admin.

**Inputs:** `media_id` is the 12-character id from the media list.

**Errors:** 404 for an unknown id or an item that is not yours.

Full guide: docs/api/media.md""",
    responses={404: {"description": "No such media (or it is not yours)."}},
)
def delete_media(request: Request, media_id: str = Path(..., description="The media id: 12 hexadecimal characters, from the media list.")) -> dict:
    item = media.get(media_id) if _ID.match(media_id) else None
    who, admin = _who(request)
    if not item or not (admin or (who and item["uploadedBy"] == who)):
        return JSONResponse({"error": "no such media"}, status_code=404)
    media.remove(media_id)
    media_evidence.apply_and_queue()
    return {"removed": media_id}
