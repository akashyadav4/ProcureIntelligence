"""Portfolio overview and the assignments behind it."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Path, Query, Request
from pydantic import BaseModel, Field

from procintel.api import security
from procintel.portfolio import overview, store

router = APIRouter(tags=["portfolio"])


@router.get("/portfolio", summary="Portfolio overview for one view",
            description="`view` sets the default scope, not access rights. Missing information is null and listed under "
                        "`coverage`. **Who:** planner.")
def get_portfolio(
    request: Request,
    view: Literal["ttl", "contract_manager"] = Query(...),
    scope: Literal["assigned", "all"] = Query("assigned", description="Assigned records or all accessible projects"),
    projectId: str | None = Query(None, description="Look at one project instead of your assignments"),
    period: Literal["7", "30", "90"] = Query("7", description="Comparison period in days"),
    region: list[str] | None = Query(None, description="Every filter can be repeated; any of its values matches"),
    country: list[str] | None = Query(None, description="Country code or name"),
    sector: list[str] | None = Query(None), theme: list[str] | None = Query(None), practice: list[str] | None = Query(None),
    projectLead: list[str] | None = Query(None), category: list[str] | None = Query(None),
    method: list[str] | None = Query(None, description="Method code, e.g. RFB"),
    stage: list[Literal["planned", "open", "awarded", "cancelled", "unknown"]] | None = Query(None),
    severity: list[Literal["high", "medium", "low"]] | None = Query(None),
) -> dict:
    return overview.portfolio(security.user_of(request) or "local", view, projectId, int(period), {
        "region": region, "country": country, "sector": sector, "theme": theme, "practice": practice, "projectLead": projectLead,
        "category": category, "method": method, "stage": stage, "severity": severity}, all_accessible=scope == "all")


class Assignment(BaseModel):
    ids: list[str] = Field(description="Project ids or contract ids; replaces what the user had", max_length=1000)


@router.get("/assignments/{username}", summary="What a user is assigned to", description="**Who:** admin.",
            dependencies=[Depends(security.require("admin"))])
def get_assignments(username: str) -> dict:
    return {"username": username, **{f"{k}s": store.assigned(username, k) for k in store.KINDS}}


@router.put("/assignments/{username}/{kind}", summary="Set what a user is assigned to", description="**Who:** admin.",
            dependencies=[Depends(security.require("admin"))])
def put_assignments(body: Assignment, username: str, kind: Literal["project", "contract"] = Path()) -> dict:
    return {"username": username, "kind": kind, "ids": store.replace(username, kind, body.ids)}
