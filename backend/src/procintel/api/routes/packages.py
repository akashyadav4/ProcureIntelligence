"""One package: its details, documents and comparable packages; and its risks and lessons from past projects. For planners and admins.

    GET /packages/{package_id}                 the package, with its documents and comparable packages
    GET /packages/{package_id}/risks-and-lessons    its risks and lessons, each citing the record or passage it rests on

A package id contains a slash (P181295/SB-HCC-458890-CS-CDS), so it is a path parameter that takes the rest of the path; the
longer route is declared first so that "/risks-and-lessons" is not taken as part of the id.
"""
from __future__ import annotations

from fastapi import APIRouter, Path, Query
from fastapi.responses import JSONResponse

from procintel.api.routes.assess import assessment
from procintel.api.state import state
from procintel.packages import catalog, lessons
from procintel.packages.schemas import PackageDetail, RisksLessons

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
