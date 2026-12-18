"""Change detection (procintel.pipeline): what is tracked, recent events, the rules that fired, and running it now."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Path, Query, Request
from fastapi.responses import JSONResponse

from procintel.api import access
from procintel.api.schemas import RuleSet
from procintel.core import intake
from procintel.jobs import store as jobs_store
from procintel.pipeline import actions, connector_config, connectors, entities, eventlog, rules, store

router = APIRouter()


@router.get(
    "/pipeline",
    summary="Show change detection in full",
    description="""**Who:** admin. No input.

Returns what is tracked (counts per entity type), `entityTypes` (how often each is read, watched fields), the active `rules` and whether they are `customised`,
`eventTypes`, `actions` (with `minHours`, the least time between two runs), and the recent `events` and `firings`.

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/pipeline.md""",
)
def get_pipeline() -> dict:
    out = store.overview()
    out["entityTypes"] = [{"name": e.name, "every": str(e.every), "watched": e.watched}
                          for e in entities.ENTITY_TYPES.values()]
    out["rules"] = [rules.to_dict(r) for r in rules.active()]
    out["customised"] = rules.customised()
    out["eventTypes"] = rules.event_types(entities.ENTITY_TYPES)
    out["actions"] = [{"name": a.name, "label": a.label, "minHours": a.min_hours} for a in actions.ACTIONS.values()]
    return out


@router.get(
    "/pipeline/connectors",
    summary="Show each source's read state",
    description="""**Who:** admin. No input.

Returns `connectors`: per source its mode, interval, cursor, last success, last error and failures in a row (reads back off after failures), and `backoffCap`.

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/pipeline.md""",
)
def get_connectors() -> dict:
    """Each source: mode, interval, cursor, last success, last error and failures in a row (it backs off)."""
    return {"connectors": connectors.status(), "backoffCap": connectors.words(connectors.BACKOFF_CAP)}


@router.put(
    "/pipeline/connectors/{name}",
    summary="Change a source's settings",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

Send the settings to change in the body: `mode`, `everyHours`, `enabled`. Values equal to the defaults reset them.
Returns the same as `GET /pipeline/connectors`.

**Errors:** 403 caller not allowed; 400 invalid change.

Full guide: docs/api/pipeline.md""",
    responses={403: {"description": "Not a signed-in admin or an administrative client address."}, 400: {"description": "The change is not valid."}},
)
def put_connector(name: Annotated[str, Path(description="Name of the source, as listed by GET /pipeline/connectors.")], change: dict, request: Request) -> dict:
    """Change a source's mode, interval (everyHours) or on/off; equal to the defaults means reset."""
    if not access.is_admin(request):
        return access.refuse("changing a connector")
    try:
        connector_config.save(name, change)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return get_connectors()


@router.get(
    "/pipeline/events",
    summary="List recent change events",
    description="""**Who:** admin. Batches of events, newest first, with the rules they fired, the jobs queued and the actions run.
Background jobs are listed too (`jobs`, newest first): by default the running ones, the ones with an error and the full refreshes.
Each has its `status`, its `error` (a refresh names the step it failed in), and `progress`: the step it is in now, a note such as a
retry, and the steps it has finished.

`type` filters by event type; `limit` is clamped to 1 to 100; `before` is a cursor (pass the `at` of the last batch you saw).
Special types: `errors` returns only failed source reads (`failedReads`) and failed jobs; `jobs` all jobs; `failed-jobs` jobs that
failed or have an error; `refresh` the full refreshes. These return no batches. A filter by an event or entity type returns no jobs.

**Errors:** 403 if the caller is not an admin.

Full guide: docs/api/pipeline.md""",
)
def get_events(
    type: Annotated[str | None, Query(description="Event type (for example Notice.added), an entity name (Notice), or errors, jobs, failed-jobs or refresh.")] = None,
    limit: Annotated[int, Query(description="Most batches to return; clamped to 1 to 100.")] = 20,
    before: Annotated[str | None, Query(description="Cursor: an ISO timestamp; only earlier events are returned.")] = None,
) -> dict:
    """Batches of events newest first, with the rules they fired, the jobs queued and the actions run."""
    return eventlog.batches(type or None, max(1, min(limit, 100)), before)


@router.post(
    "/pipeline/rules/dry-run",
    summary="Try rules without saving them",
    description="""**Who:** admin. Nothing is saved.

Send `rules` (at most 200). Replays the last days' events through them and through the active rules.
Returns `days`, `candidate` and `current`, each with batches, events, rules fired and actions.

**Errors:** 400 invalid rules (`detail` says what is wrong per rule).

Full guide: docs/api/pipeline.md""",
    responses={400: {"description": "Invalid rules; detail says what is wrong per rule."}},
)
def post_dry_run(req: RuleSet) -> dict:
    """What the given rules would have done on the last days' events; nothing is saved."""
    candidate = [rules.from_dict(r) for r in req.rules]
    errors = rules.validate(candidate, entities.ENTITY_TYPES, actions.ACTIONS)
    if errors:
        return JSONResponse({"error": "invalid rules", "detail": errors}, status_code=400)
    batches = store.recent_batches(entities.now() - rules.DRY_RUN_DAYS)
    return {"days": rules.DRY_RUN_DAYS.days, "candidate": rules.dry_run(candidate, batches, actions.ORDER),
            "current": rules.dry_run(rules.active(), batches, actions.ORDER)}


@router.put(
    "/pipeline/rules",
    summary="Save detection rules",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

Replaces the active rules with `rules`, checked first.
Returns the full detection overview, as `GET /pipeline`.

**Errors:** 403 caller not allowed; 400 invalid rules.

Full guide: docs/api/pipeline.md""",
    responses={403: {"description": "Not a signed-in admin or an administrative client address."}, 400: {"description": "Invalid rules; detail says what is wrong per rule."}},
)
def put_rules(req: RuleSet, request: Request) -> dict:
    if not access.is_admin(request):
        return access.refuse("changing pipeline rules")
    errors = rules.save([rules.from_dict(r) for r in req.rules], entities.ENTITY_TYPES, actions.ACTIONS)
    if errors:
        return JSONResponse({"error": "invalid rules", "detail": errors}, status_code=400)
    return get_pipeline()


@router.post(
    "/pipeline/rules/reset",
    summary="Restore the built-in rules",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

No input. Discards custom rules.
Returns the full detection overview, as `GET /pipeline`, with `customised: false`.

**Errors:** 403 caller not allowed.

Full guide: docs/api/pipeline.md""",
    responses={403: {"description": "Not a signed-in admin or an administrative client address."}},
)
def reset_rules(request: Request) -> dict:
    if not access.is_admin(request):
        return access.refuse("resetting pipeline rules")
    rules.reset()
    return get_pipeline()


@router.post(
    "/pipeline/detect",
    summary="Run change detection now",
    description="""**Who:** admin. Accepted from a signed-in admin or an administrative client address (PROCINTEL_ADMIN_CLIENTS).

Queues a detection run regardless of the intervals: every entity type, or only those in `types`.
Returns `queued` (job id) and `note`; `queued` is null if a run is already waiting or running.

**Errors:** 403 caller not allowed; 409 data intake is switched off; 400 unknown entity type.

Full guide: docs/api/pipeline.md""",
    responses={403: {"description": "Not a signed-in admin or an administrative client address."}, 409: {"description": "Data intake is switched off."}, 400: {"description": "Unknown entity type in types."}},
)
def post_detect(
    request: Request,
    types: Annotated[str | None, Query(description="Comma-separated entity types, for example Document,Notice. Empty means all.")] = None,
) -> dict:
    """Queue a detection run now, regardless of the intervals: every entity type, or ?types=Document,Notice."""
    if not access.is_admin(request):
        return access.refuse("starting change detection")
    if not intake.is_on():
        return JSONResponse({"error": intake.message("reading the sources")}, status_code=409)
    chosen = [t for t in (types or "").split(",") if t]
    unknown = [t for t in chosen if t not in entities.ENTITY_TYPES]
    if unknown:
        return JSONResponse({"error": f"unknown entity types {unknown}"}, status_code=400)
    jid = jobs_store.enqueue("detect_changes", "requested from the Settings page",
                             {"force": True} | ({"types": chosen} if chosen else {}), dedupe=False)
    return {"queued": jid, "note": None if jid else "a detection run is already waiting or running"}
