"""Word files of what the page shows (procintel.reports.word): the plan and a package assessment."""
from __future__ import annotations

import re
from datetime import date

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response

from procintel.reports import word

router = APIRouter()
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
MAX_PACKAGES = 200


def _who(request: Request) -> str | None:
    """The caller's own user name: the file is theirs (logs keep a pseudonym instead)."""
    user = getattr(request.state, "user", None)
    return user["username"] if user else None


def _file(data: bytes, stem: str) -> Response:
    name = re.sub(r"[^A-Za-z0-9_-]+", "-", stem).strip("-")[:60] or "export"
    return Response(data, media_type=DOCX, headers={"Content-Disposition": f'attachment; filename="{name}-{date.today()}.docx"'})


@router.post(
    "/export/plan",
    summary="Download the plan as a Word file",
    description="""Build a Word (.docx) file of the plan the page shows. Send `packages` (at most 200), their forecasts and the scheduled plan, with an optional `title`.
Returns the file as a download named after the title and today's date.
**Who:** planner.
**Errors:** 400 the body is not a plan, or has more than 200 packages; 401 not signed in.

Full guide: docs/api/exports.md""",
    responses={200: {"description": "The Word file", "content": {DOCX: {}}},
               400: {"description": "Not a plan, or too many packages"}, 401: {"description": "Not signed in"}},
)
async def export_plan(request: Request) -> Response:
    body = await request.json()
    if not isinstance(body, dict) or not isinstance(body.get("packages"), list) or len(body["packages"]) > MAX_PACKAGES:
        return JSONResponse({"error": "send the plan: packages, forecasts and the scheduled plan"}, status_code=400)
    return _file(word.plan_docx(body, _who(request)), body.get("title") or "procurement-plan")


@router.post(
    "/export/assessment",
    summary="Download an assessment as a Word file",
    description="""Build a Word (.docx) file of one package assessment. Send the `request` you assessed and the `response` you got back.
Returns the file as a download named after the country, group and method.
**Who:** planner.
**Errors:** 400 the body has no `response` object; 401 not signed in.

Full guide: docs/api/exports.md""",
    responses={200: {"description": "The Word file", "content": {DOCX: {}}},
               400: {"description": "No assessment response in the body"}, 401: {"description": "Not signed in"}},
)
async def export_assessment(request: Request) -> Response:
    body = await request.json()
    if not isinstance(body, dict) or not isinstance(body.get("response"), dict):
        return JSONResponse({"error": "send the assessment: request and response"}, status_code=400)
    req = body.get("request") or {}
    return _file(word.assessment_docx(body, _who(request)),
                 f"assessment-{req.get('countryCode', '')}-{req.get('procGroup', '')}-{req.get('methodCode', '')}")
