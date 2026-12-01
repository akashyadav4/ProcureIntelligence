"""Background jobs and data reload."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Path, Request
from fastapi.responses import JSONResponse

from procintel.api import access, background, security
from datetime import datetime, timedelta, timezone

from procintel.api.schemas import JobLater, JobRequest
from procintel.api.state import reload_lock, reload_state, state
from procintel.jobs import store as jobs_store

router = APIRouter()
admin = [Depends(security.require("admin"))]


@router.post(
    "/admin/reload",
    summary="Reload refreshed data",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS). The refresh script uses this.

Loads refreshed data (search index and what answers use) without a restart; about a minute of work.
Returns `ok`, `seconds` and `passages` (the number of passages loaded).

**Errors:** 403 caller not allowed; 409 a reload is already running.

Full guide: docs/api/jobs.md""",
    responses={403: {"description": "Not a signed-in admin or an administrative client address."}, 409: {"description": "A reload is already running."}},
)
def post_reload(request: Request) -> dict:
    """Load refreshed data without restarting (procintel.ingestion.refresh calls this when given --reload-url): from an
    admin's session or from an administrative client address (the refresh script); about a minute of work."""
    if not access.is_admin(request):
        return access.refuse("reload")
    if reload_lock.locked():
        return JSONResponse({"error": "a reload is already running"}, status_code=409)
    secs = reload_state()
    return {"ok": True, "seconds": round(secs, 1), "passages": len(state().retriever.records)}


@router.get(
    "/jobs",
    dependencies=admin,
    summary="Show the job queue",
    description="""**Who:** admin. No input.

Returns `jobs` (the 30 most recent, newest first, with status, priority, `result`, `error`, `attempts`), `kinds` (each kind's default priority) and `lightKinds` (kinds that may run while users are active).
Also the worker state: `workerOn`, `workerMode`, `idleSeconds`, `runAfterIdleSeconds`, `waitsForModels`, `modelsFreeSeconds`.

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/jobs.md""",
)
def get_jobs() -> dict:
    names = {v: k for k, v in jobs_store.PRIORITIES.items()}
    jobs = [j | {"priority": names.get(j.get("priority"), "normal")} for j in jobs_store.recent()]
    kinds = {k: jobs_store.DEFAULT_PRIORITY.get(k, "normal") for k in sorted(jobs_store.DEFAULT_PRIORITY)}
    from procintel.jobs import worker
    return {"jobs": jobs, "kinds": kinds, "lightKinds": sorted(worker.LIGHT)} | background.status()


@router.post(
    "/jobs",
    dependencies=admin,
    summary="Queue a background job",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

`kind` is one of `drift_check`, `retrain`, `refresh`, `feedback_review`; `reason` (up to 200 characters) is shown in the queue; `priority` overrides the kind's default.
Returns `queued` (job id) and `note`. Only one job of a kind waits or runs at a time: then `queued` is null.

**Errors:** 403 caller not allowed; 422 invalid kind or priority.

Full guide: docs/api/jobs.md""",
    responses={403: {"description": "Not a signed-in admin or an administrative client address."}},
)
def post_job(req: JobRequest, request: Request) -> dict:
    if not access.is_admin(request):
        return access.refuse("queueing a job")
    job_id = jobs_store.enqueue(req.kind, req.reason, priority=req.priority)
    return {"queued": job_id, "note": None if job_id else "a job of this kind is already waiting or running"}


LATER = {"30m": timedelta(minutes=30), "1h": timedelta(hours=1), "2h": timedelta(hours=2), "4h": timedelta(hours=4)}
TONIGHT_HOUR = 22   # "tonight": from this hour, local time, when nobody is expected to use the app


def start_time(when: str, now: datetime | None = None) -> datetime:
    """The naive UTC time a job may start for a choice in the queue (the store keeps UTC)."""
    now = now or datetime.now().astimezone()                      # local time with its offset
    if when == "tonight":
        at = now.replace(hour=TONIGHT_HOUR, minute=0, second=0, microsecond=0)
        at = max(at, now)
    else:
        at = now + LATER[when]
    return at.astimezone(timezone.utc).replace(tzinfo=None)


def _queue_action(ok: bool) -> dict:
    if not ok:
        return JSONResponse({"error": "only a waiting or running job can be paused or moved"}, status_code=409)
    return get_jobs()


@router.post(
    "/jobs/{job_id}/pause",
    dependencies=admin,
    summary="Pause a background job",
    description="""**Who:** admin. Holds the job until it is resumed; a running one stops after its current step and keeps its place.

Returns the full queue, as `GET /jobs`.

**Errors:** 409 only a waiting or running job can be paused or moved.

Full guide: docs/api/jobs.md""",
    responses={409: {"description": "Only a waiting or running job can be paused or moved."}},
)
def post_pause(job_id: Annotated[str, Path(description="Id of the job, as listed by GET /jobs.")]) -> dict:
    """Pause a job until it is resumed; a running one stops after its current step and keeps its place."""
    return _queue_action(jobs_store.hold(job_id))


@router.post(
    "/jobs/{job_id}/resume",
    dependencies=admin,
    summary="Resume a paused or delayed job",
    description="""**Who:** admin. Undoes a pause or a later start: the job runs as soon as the worker can take it.

Returns the full queue, as `GET /jobs`.

**Errors:** 409 only a waiting or running job can be paused or moved.

Full guide: docs/api/jobs.md""",
    responses={409: {"description": "Only a waiting or running job can be paused or moved."}},
)
def post_resume(job_id: Annotated[str, Path(description="Id of the job, as listed by GET /jobs.")]) -> dict:
    """Undo a pause or a later start: the job runs as soon as the worker can take it."""
    return _queue_action(jobs_store.resume(job_id))


@router.post(
    "/jobs/{job_id}/later",
    dependencies=admin,
    summary="Delay a job until later",
    description="""**Who:** admin. Starts the job no earlier than the chosen `when`: `30m`, `1h`, `2h`, `4h` or `tonight` (22:00 local time, or now if that has passed).

A running job stops after its current step and resumes then.
Returns the full queue, as `GET /jobs`.

**Errors:** 409 only a waiting or running job can be paused or moved; 422 invalid `when`.

Full guide: docs/api/jobs.md""",
    responses={409: {"description": "Only a waiting or running job can be paused or moved."}},
)
def post_later(job_id: Annotated[str, Path(description="Id of the job, as listed by GET /jobs.")], req: JobLater) -> dict:
    """Start a job no earlier than the chosen time; a running one stops after its current step and resumes then."""
    return _queue_action(jobs_store.later(job_id, start_time(req.when)))
