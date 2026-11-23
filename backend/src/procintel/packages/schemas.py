"""The shapes the package endpoints return. FastAPI turns these into the API documentation, so every field says what it holds."""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field

from procintel.projects.schemas import Country, DocumentRef


class Comparable(BaseModel):
    """A past or current package that is like this one, and why."""
    packageId: str
    projectId: str
    projectName: str
    countryCode: str
    method: str = Field(description="Procurement method code, e.g. RFB")
    description: str | None
    tenderToAwardDays: int | None = Field(description="Days from tender notice to award; null when not awarded or not known")
    valueUsd: int | None = Field(description="Contract value in US dollars at the award year's rate; null when not given")
    rebid: bool = Field(description="True when there is evidence the package was tendered again")
    reasons: list[str] = Field(description="Why it is comparable, one short phrase each, e.g. 'same country', 'same method'")
    reason: str = Field(description="The reasons as one sentence")


class PackageNotices(BaseModel):
    noticeId: str
    type: str | None
    date: str | None
    version: Any = None
    awardDate: str | None


class PackageDetail(BaseModel):
    """One package: its status and forecast (as /monitoring/package), its documents with links, and comparable packages."""
    packageId: str
    projectId: str
    projectName: str | None
    projectUrl: str = Field(description="The project's page on the World Bank site; its procurement tab lists the notices")
    country: Country | None
    description: str | None
    procGroup: str = Field(description="GO goods, CW civil works, CS consulting services, NC non-consulting services")
    methodCode: str | None
    valueUsd: int | None = Field(description="Estimated or awarded value in US dollars at the award year's rate; null when not given")
    status: str = Field(description="active, finished, replaced or stale (see monitoring)")
    phase: str | None
    reason: str | None = Field(description="In words, why it has this status")
    ageDays: int | None
    tenderStart: str | None
    awardDate: str | None
    lastNotice: str | None
    contractEnd: str | None
    closingDate: str | None
    warnings: list[str]
    forecast: dict[str, Any] | None = Field(description="Award and contract-end forecast for an active package; null otherwise (same shape as /monitoring/package)")
    isr: dict[str, Any] | None
    notices: list[PackageNotices] = Field(description="The package's procurement notices, oldest first. A notice has no page of its own: the project's procurement page (projectUrl) lists them")
    documents: list[DocumentRef] = Field(description="The project's reports we hold, newest first, each with its links")
    comparables: list[Comparable] = Field(description="Packages like this one, closest first, each with the reasons")


class Source(BaseModel):
    """What a risk rests on: a past package, a report or an indicator."""
    kind: str = Field(description="package, report or indicator")
    ref: str
    label: str
    detail: str
    url: str | None


class Risk(BaseModel):
    id: str
    label: str
    level: str = Field(description="high, medium or low")
    stage: str | None = Field(description="The stage of procurement it bites on, e.g. bidding; null when it spans the timeline")
    basis: str = Field(description="What the risk comes from: statistic, model, indicator, ...")
    detail: str
    sources: list[Source] = Field(description="The records it rests on")
    cited: bool = Field(description="False when no source record is attached; show it as unsupported")


class Citation(BaseModel):
    id: str
    docId: str
    docType: str
    title: str
    section: str
    quote: str
    url: str | None
    projectId: str
    projectName: str
    countryCode: str


class Lesson(BaseModel):
    """A passage from a past report that bears on this package."""
    text: str = Field(description="The passage, as written in the report")
    citation: Citation
    relevance: float = Field(description="0 to 1, 1 the most relevant of those found")
    why: list[str] = Field(description="What it matched this package on, e.g. 'same country', 'Civil Works terms'")
    stage: str | None


class RisksLessons(BaseModel):
    packageId: str
    risks: list[Risk]
    lessons: list[Lesson]
    caveats: list[str] = Field(description="Plain sentences to show with the answer")
