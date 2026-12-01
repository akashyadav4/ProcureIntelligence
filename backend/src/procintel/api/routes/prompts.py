"""Prompts (procintel.core.prompts): their versions, saving a candidate, activating a version."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Path, Request
from fastapi.responses import JSONResponse

from procintel.api import access
from procintel.api.schemas import PromptActivate, PromptSave
from procintel.core import prompts
from procintel.jobs import store as jobs_store

router = APIRouter()


@router.get(
    "/prompts",
    summary="List every prompt with its versions",
    description="""**Who:** admin. No input.

Returns `prompts`: for each prompt its versions (0 is the shipped default), which one is active, and `evaluatedBy`.
A version carries `created`, `note`, `activated` and `evaluation` once those happen.

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/prompts.md""",
)
def get_prompts() -> dict:
    return {"prompts": prompts.listing()}


@router.post(
    "/prompts/{name}",
    summary="Save a new prompt version",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

Saves `text` (1 to 8000 characters) with an optional `note` as a candidate version. It is not used until activated.
For prompts used in answering, an evaluation job against the active version is queued.
Returns `version` (the new number) and `evaluationJob` (job id or null).

**Errors:** 403 caller not allowed; 404 unknown prompt; 400 invalid text (for example empty).

Full guide: docs/api/prompts.md""",
    responses={403: {"description": "Not a signed-in admin or an administrative client address."}, 404: {"description": "No prompt with this name."}, 400: {"description": "The text is not valid, for example empty."}},
)
def post_prompt(name: Annotated[str, Path(description="Prompt name, as listed by GET /prompts.")], req: PromptSave, request: Request) -> dict:
    """Save a new version as a candidate; prompts used in answering get an evaluation job against the active one."""
    if not access.is_admin(request):
        return access.refuse("changing a prompt")
    if name not in prompts.PROMPTS:
        return JSONResponse({"error": f"no prompt named {name!r}"}, status_code=404)
    try:
        v = prompts.save(name, req.text, req.note)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    job = None
    if prompts.PROMPTS[name].evaluated_by == "answers":
        job = jobs_store.enqueue("prompt_evaluate", f"prompt {name} version {v}", {"name": name, "version": v},
                                 dedupe=False)
    return {"version": v, "evaluationJob": job}


@router.post(
    "/prompts/{name}/activate",
    summary="Use a saved prompt version",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

Makes the given `version` the one in use from the next request.
Returns the full `prompts` list.

**Errors:** 403 caller not allowed; 404 no such version of this prompt.

Full guide: docs/api/prompts.md""",
    responses={403: {"description": "Not a signed-in admin or an administrative client address."}, 404: {"description": "No such version of this prompt."}},
)
def activate_prompt(name: Annotated[str, Path(description="Prompt name, as listed by GET /prompts.")], req: PromptActivate, request: Request) -> dict:
    if not access.is_admin(request):
        return access.refuse("activating a prompt")
    try:
        prompts.activate(name, req.version)
    except (KeyError, FileNotFoundError):
        return JSONResponse({"error": f"no version {req.version} of prompt {name!r}"}, status_code=404)
    return {"prompts": prompts.listing()}
