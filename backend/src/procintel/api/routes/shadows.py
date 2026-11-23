"""Shadow builds (procintel.learning.shadows): their state and evaluation, and queueing build, evaluate, promote."""
from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Path, Request
from fastapi.responses import JSONResponse

from procintel.api import access
from procintel.jobs import store as jobs_store
from procintel.learning import shadows

router = APIRouter()
JOB = {"build": "shadow_build", "evaluate": "shadow_evaluate", "promote": "shadow_promote"}


@router.get(
    "/shadows",
    summary="List shadow builds",
    description="""**Who:** admin. No input.

Returns `shadows` (builds that exist, with status, build and evaluation times, metrics, promotion time) and `available` (kinds that can be built).

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/shadows.md""",
)
def get_shadows() -> dict:
    return {"shadows": shadows.states(),
            "available": [{"name": s.name, "label": s.label} for s in shadows.SHADOWS.values()]}


@router.post(
    "/shadows/{name}/{action}",
    summary="Build, evaluate, promote or discard a shadow",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

`build`, `evaluate` and `promote` queue a background job and return `queued` (job id) and `note` (`queued` is null if a job of that kind is already waiting or running).
`discard` deletes the shadow at once and returns `discarded`.
`promote` swaps the shadow's tables in as the live ones: read the evaluation first.

**Errors:** 403 caller not allowed; 404 unknown shadow; 422 unknown action.

Full guide: docs/api/shadows.md""",
    responses={403: {"description": "Not a signed-in admin or an administrative client address."}, 404: {"description": "No shadow build with this name."}},
)
def post_shadow(
    name: Annotated[str, Path(description="Shadow build name, as listed by GET /shadows.")],
    action: Annotated[Literal["build", "evaluate", "promote", "discard"], Path(description="What to do: build, evaluate, promote or discard.")],
    request: Request,
) -> dict:
    if not access.is_admin(request):
        return access.refuse(f"{action} of a shadow build")
    if name not in shadows.SHADOWS:
        return JSONResponse({"error": f"no shadow build named {name!r}"}, status_code=404)
    if action == "discard":
        shadows.discard(name)
        return {"discarded": name}
    jid = jobs_store.enqueue(JOB[action], f"{action} shadow {name} (requested)", {"name": name})
    return {"queued": jid, "note": None if jid else "a job of this kind is already waiting or running"}
