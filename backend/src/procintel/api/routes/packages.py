"""One package: its details, documents and comparable packages; and its risks and lessons from past projects. For planners and admins.

    GET /packages/{package_id}                 the package, with its documents and comparable packages
    POST /packages/{package_id}/plan-check     review a plan you provide for the package against the checklist
    GET /plan-checks                           the checklist
    GET /packages/{package_id}/risks-and-lessons    its risks and lessons, each citing the record or passage it rests on
    GET /packages/{package_id}/map             the map snapshot: stage, sites, activities, layers, sources (sample sites for now)
    GET /packages/{package_id}/timeline        the stages with planned, actual and predicted days
    GET /packages/{package_id}/actions         what to do before the plan is finalized: blank plan fields, lessons that apply, and actions

A package id contains a slash (P181295/SB-HCC-458890-CS-CDS), so it is a path parameter that takes the rest of the path; the
longer route is declared first so that "/risks-and-lessons" is not taken as part of the id.
"""
from __future__ import annotations

from starlette.concurrency import run_in_threadpool
from fastapi import APIRouter, File, Form, Path, Query, UploadFile
from fastapi.responses import JSONResponse

from procintel.api.routes.assess import assessment
from procintel.api.state import state
from procintel.packages import actions, catalog, lessons, site_map, stage_timeline
from procintel.packages.plan_source import PlanUnavailable
from procintel.plancheck import config as plan_config, reader as plan_reader, run as plan_run
from procintel.plancheck.schemas import ChecklistResponse, PlanCheckResult
from procintel.packages.schemas import PackageActions, PackageDetail, PackageStageTimeline, RisksLessons

router = APIRouter(tags=["packages"])
NO_SUCH = JSONResponse({"error": "no such package"}, status_code=404)


@router.get("/packages/{package_id:path}/risks-and-lessons", response_model=RisksLessons, summary="Get a package's risks and lessons",
            description="""The risks for the package, each with the records it rests on, and lessons from past reports, each with the passage it
comes from and why it matched.

The package is assessed as if it were being planned (the same assessment as `POST /assess`), using its country, procurement
group, method, value and description. A risk with no record behind it has `cited: false`: show it as unsupported.
A language model picks the lessons, so the call takes several seconds.

**Who:** planner (the bearer token works).
**Errors:** 404 no such package; 409 the package has no country or no procurement method, so it cannot be assessed.
The package id contains a slash (`P181295/SB-HCC-458890-CS-CDS`): put it in the path as it is.

Full guide: docs/api/packages.md""",
            responses={404: {"description": "No such package"}, 409: {"description": "The package lacks a country or a method"}})
def get_risks_lessons(package_id: str = Path(description="The package id, as the monitoring and project calls show it; it contains a slash")) -> dict:
    """Risks for the package, each with the records it rests on, and lessons from past reports with their citations. Takes
    several seconds: a language model picks the lessons."""
    try:
        out = lessons.risks_and_lessons(package_id, assessment)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=409)
    return out if out else JSONResponse({"error": "no such package"}, status_code=404)


@router.get("/packages/{package_id:path}/map", summary="Get the map snapshot of a package",
            description="""One snapshot for the package map: the stage, the sites (GeoJSON, longitude then latitude), the activities with their own outlines,
the street and satellite layers, and the sources behind them. `asOf` (YYYY-MM-DD, today or earlier) gives the state on that day; leave it out for the latest.
`includeSatellite=true` adds the latest usable satellite scene captured on or before the date.

**Today's data:** the project data holds no site coordinates yet. The stage and timeline are real; sites and activities are SAMPLE data for the packages in
`sample_sites.json`, and any other package gets ONE point, the most precise place of its project (`precision` `place`, `region` or `country`; several places of one level give their centre and `properties.basis` says so; `properties.scope` is `project`). The places come from the World Bank IATI files and the Country API (capital city). Tiles default to OpenStreetMap (streets) and Esri World Imagery
(satellite); change them with `PROCINTEL_MAP_STREET_URL` and `PROCINTEL_MAP_SATELLITE_URL`.

**Who:** planner (the bearer token works).
**Errors:** 400 bad or future `asOf`; 404 no such package; 503 the package store cannot answer.

Full guide: docs/api/packages.md""",
            responses={400: {"description": "Invalid asOf"}, 404: {"description": "No such package"}, 503: {"description": "Store unavailable"}})
def get_package_map(package_id: str = Path(description="The package id; it contains a slash"),
                    asOf: str | None = Query(None, description="Date YYYY-MM-DD, today or earlier; omit for the latest state"),
                    includeSatellite: bool = Query(False, description="True when the satellite layer is on")):
    from procintel.monitoring import places, views
    try:
        day = site_map.parse_as_of(asOf)
    except site_map.BadDate as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    try:
        base = views.package(package_id)
        if base is None:
            return NO_SUCH
        where = places.of_projects([base["projectId"]]).get(base["projectId"], [])
        return site_map.snapshot(package_id, base, day, includeSatellite, places=where)
    except Exception:
        return JSONResponse({"error": "the package store cannot answer now"}, status_code=503)


@router.get("/packages/{package_id:path}/timeline", response_model=PackageStageTimeline, summary="Get stage timeline of a package",
            description="""The stages of one package, each with **planned days**, **actual days** and **predicted days**, and the plan's own milestones.

Stages: `preparation_to_tender` (draft documents to the tender notice), `tender_to_award`, `award_to_signing`, `tender_to_signing` (the plan dates these two
as one span) and `signing_to_completion`. A stage that is over (`completed`) shows `actualDays` against `plannedDays`; one under way or ahead shows
`predictedDays` against `plannedDays`. When the contract has ended (`contractEnded`) there are no predictions at all, only planned and actual days.

Planned and actual dates come from the table of the project's **latest public procurement plan**: every milestone (draft documents, notice, documents issued,
opening, evaluation report and recommendation for award, signed contract, contract completion) has a Planned and an Actual column, listed in `milestones`.
If the plan's table cannot be read, a language model reads the planned notice, signing and completion dates from its text (about 10 to 30 s) and there are no
actual dates from the plan. Pass `planned=false` to skip the plan. Days that cannot be known are null with the reason in `note`: the plan has no award date,
and a package the plan does not show as completed has no actual completion date.

**Who:** planner (the bearer token works). **Errors:** 404 no such package. A missing plan or model does not fail the call: planned days are null and `caveats` says why.

Full guide: docs/api/packages.md""",
            responses={404: {"description": "No such package"}})
def get_package_timeline(package_id: str = Path(description="The package id, as the monitoring and project calls show it; it contains a slash"),
                         planned: bool = Query(True, description="Read the procurement plan for the planned days (slower); false leaves them null")) -> dict:
    """The package's stages with planned, actual and predicted days."""
    out = stage_timeline.package_timeline(package_id, state(), planned=planned)
    return out if out else JSONResponse({"error": "no such package"}, status_code=404)


@router.get("/packages/{package_id:path}/actions", response_model=PackageActions, summary="Get actions before a plan is finalized",
            description="""Helps a procurement specialist review one package before the procurement plan is finalized.

1. The package's row is read in the project's **latest public procurement plan** (from the World Bank's documents list). Its core fields are
   copied out with the words they came from; applicable fields with no value are `missing_fields`, fields PRISM could not check are
   `unavailable_fields`.
2. Lessons from past reports that match the package (as in `/risks-and-lessons`) are each checked against the plan row: `applies`,
   `does_not_apply` or `insufficient_evidence`. `applies` always has words from the plan behind it.
3. Each finding that applies gets an action. Every finding and field points at `sources`: the plan passage and the past report passage.

A language model reads the plan and judges the lessons, so the call takes tens of seconds. The result is an aid: the specialist decides.
Lists are empty (with 200) when a check finds nothing.

**Who:** planner (the bearer token works).
**Errors:** 404 no such package; 422 the project has no public procurement plan PRISM can read, or the plan has no row for this package;
503 no language model. The package id contains a slash (`P181295/SB-HCC-458890-CS-CDS`): put it in the path as it is.

Full guide: docs/api/packages.md""",
            responses={404: {"description": "No such package"}, 422: {"description": "No readable public procurement plan, or no row for the package in it"},
                       503: {"description": "No language model is configured"}})
def get_package_actions(package_id: str = Path(description="The package id, as the monitoring and project calls show it; it contains a slash")) -> dict:
    """Missing plan fields, lessons that apply to the package and the actions to take, each with its sources. Takes tens of seconds."""
    try:
        out = actions.package_actions(package_id, state())
    except actions.NoModel as e:
        return JSONResponse({"error": str(e)}, status_code=503)
    except PlanUnavailable as e:
        return JSONResponse({"error": str(e)}, status_code=422)
    return out if out else JSONResponse({"error": "no such package"}, status_code=404)


@router.get("/packages/{package_id:path}", response_model=PackageDetail, summary="Get one package",
            description="""One procurement package: its status and forecast, its project's reports with links, and comparable packages.

- **Status and forecast:** the same as `GET /monitoring/package` (status, phase, dates, expected award; a forecast only for active packages).
- **Documents:** the package's `notices`, and the project's reports with PDF and text links. A notice has no page of its own: the
  project's procurement page (`projectUrl`) lists them.
- **Comparables:** packages like this one, closest first, each with the reasons it is comparable (same country, same method, similar
  value, similar description) and how long its award took.

**Who:** planner (the bearer token works).
**Errors:** 404 no such package. The package id contains a slash (`P181295/SB-HCC-458890-CS-CDS`): put it in the path as it is.

Full guide: docs/api/packages.md""",
            responses={404: {"description": "No such package"}})
def get_package(package_id: str = Path(description="The package id, as the monitoring and project calls show it; it contains a slash"),
                comparables: int = Query(5, ge=0, le=20, description="How many comparable packages to return (0 to 20)")) -> dict:
    """The package's status and forecast, the project's reports with links, and comparable packages with the reasons."""
    out = catalog.get_package(package_id, state().similar, comparables)
    return out if out else JSONResponse({"error": "no such package"}, status_code=404)


@router.get("/plan-checks", response_model=ChecklistResponse, summary="List the plan-check checklist",
            description="""The checks that `POST /packages/{package_id}/plan-check` runs: an id, a short name and the question each asks.
Use it to draw the checklist before a plan is checked, and for the ids of the optional `checks` field.

The checklist is data, not code: `checks.json` ships with the code, and `plan_checks.json` in the data folder changes, switches off or adds
checks (the file is read on every call). `overrides` says why that file was ignored, if it was.

**Who:** planner (the bearer token works).

Full guide: docs/api/plan-check.md""")
def get_plan_checks() -> dict:
    import json
    version = json.loads(plan_config.SHIPPED.read_text())["version"]
    return {"version": version, "overrides": plan_config.override_problem(),
            "checks": [{"id": c["id"], "name": c["name"], "question": c["question"], "uses_history": c.get("history")} for c in plan_config.checks()]}


@router.post("/packages/{package_id:path}/plan-check", response_model=PlanCheckResult, summary="Check a procurement plan for a package",
             description="""Reviews a procurement plan **you provide** for one package against the checklist (`GET /plan-checks`: scope clarity, cost
estimate, funding, schedule, procurement approach, responsibilities) and returns Pass, Flag or Not checkable for each, with a short
reason and the evidence.

Send the plan as a multipart form: a `file` (any of the accepted formats) or its text in `text`. A plan is for a whole project and can
hold hundreds of packages, so the package is found in it by its activity reference (the part of the id after the slash), then the
number inside it, then its description; a small plan is read whole. `locatedBy` says how. `checks` is an optional comma-separated list
of check ids to run only those.

How to read the result: **Pass** is clearly met and always has evidence (words found in the plan, or a comparison with past packages);
**Flag** means the information is there but falls short or looks unrealistic; **Not checkable** means the plan does not contain what is
needed. Missing facts are listed in `missing`. Nothing is stored. The result is an aid: the Bank procurement specialist decides.
The plan text is sent to the configured language model (Settings, Models).

**Who:** planner (the bearer token works). Takes tens of seconds: the facts are extracted, then each check is judged.
**Errors:** 400 no plan, unsupported or unreadable file, or an unknown check id; 404 no such package; 413 file too large; 503 no language model.

Full guide: docs/api/plan-check.md""",
             responses={400: {"description": "No plan, an unsupported or unreadable file, or an unknown check id"},
                        404: {"description": "No such package"}, 413: {"description": "The file is too large"},
                        503: {"description": "No language model is configured"}})
async def post_plan_check(
        package_id: str = Path(description="The package id, as the monitoring and project calls show it; it contains a slash"),
        file: UploadFile | None = File(default=None, description="The plan: PDF, Word, text, Markdown, HTML or CSV, up to 50 MB"),
        text: str = Form(default="", description="The plan's text, instead of a file"),
        checks: str = Form(default="", description="Optional: run only these checks, as comma-separated ids from GET /plan-checks")):
    only = [c.strip() for c in checks.split(",") if c.strip()] or None
    content = await file.read(plan_reader.MAX_BYTES + 1) if file is not None else None
    if content is not None and len(content) > plan_reader.MAX_BYTES:
        return JSONResponse({"error": f"the file is larger than {plan_reader.MAX_BYTES // 2**20} MB"}, status_code=413)
    try:
        # the model calls take tens of seconds: off the event loop, so other requests are not held up
        out = await run_in_threadpool(plan_run.check_plan, package_id, filename=file.filename if file else None, content=content or None,
                                      pasted=text, state=state(), only=only)
    except plan_run.NoModel as e:
        return JSONResponse({"error": str(e)}, status_code=503)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return out if out else JSONResponse({"error": "no such package"}, status_code=404)
