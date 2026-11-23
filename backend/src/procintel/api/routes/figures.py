"""The image of a figure cited as evidence (procintel.ingestion.doc_figures keeps them in blob storage)."""
from __future__ import annotations

import re
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path
from fastapi.responses import Response

from procintel.core import blob
from procintel.ingestion import doc_figures

router = APIRouter()
_DOC = re.compile(r"^[A-Za-z0-9_-]{1,80}$")


@router.get(
    "/figures/{doc_id}/{figure_number}",
    summary="Get the image of a cited figure",
    description="""Return one figure of a report as a PNG image, such as a figure an answer cites as evidence.
The browser may cache it for a day.
**Who:** planner.
**Errors:** 401 not signed in; 404 unknown report or figure number.

Full guide: docs/api/figures.md""",
    responses={401: {"description": "Not signed in"}, 404: {"description": "No such figure"}},
)
def figure_image(doc_id: Annotated[str, Path(description="Report id, as in a citation's docId")],
                 figure_number: Annotated[int, Path(description="Figure number within the report, counted from 0")]) -> Response:
    """The PNG of one figure of a report. The ids are checked before they become a storage key."""
    if not _DOC.match(doc_id) or not 0 <= figure_number < 1000:
        raise HTTPException(404, "no such figure")
    data = blob.store().get(doc_figures.image_key(doc_id, figure_number))
    if data is None:
        raise HTTPException(404, "no such figure")
    return Response(data, media_type="image/png", headers={"Cache-Control": "private, max-age=86400"})
