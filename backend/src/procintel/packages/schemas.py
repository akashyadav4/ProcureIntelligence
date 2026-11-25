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


class FieldIssue(BaseModel):
    """A core field of the package row in the procurement plan that is blank, or that could not be checked."""
    field: str = Field(description="One of activity_reference, description, category, procurement_method, review_type, estimated_amount, planned_notice_or_invitation_date, planned_signing_date")
    reason: str
    source_ids: list[str] = Field(description="Ids in `sources` that show where the row is")


class ActionFinding(BaseModel):
    """A lesson from a past report, whether the same condition is in this package, and the evidence for both."""
    id: str = Field(description="F1, F2, ...; an action points at it")
    risk: str = Field(description="The risk the past report shows")
    lesson: str = Field(description="The passage from the past report, as written")
    similarity: str = Field(description="Why the past package or project is like this one")
    applicability: str = Field(description="applies, does_not_apply or insufficient_evidence. 'applies' always has a quote from the plan behind it")
    reason: str = Field(description="What the plan or the package facts show about the same condition")
    past_source_ids: list[str] = Field(description="Ids in `sources` of the past report passage")
    package_source_ids: list[str] = Field(description="Ids in `sources` of the plan row and the plan passages that support the result")


class PackageAction(BaseModel):
    finding_id: str = Field(description="The finding (with result `applies`) this action answers")
    title: str
    instruction: str = Field(description="What to do, specific to this package")


class ActionSource(BaseModel):
    id: str
    url: str | None = Field(description="A public link; a plan passage on a PDF page links to that page when it is known")
    location: str = Field(description="Where in the document")
    evidence: str = Field(description="The passage or field that supports the result")


class PackageActions(BaseModel):
    package_id: str
    project_id: str
    missing_fields: list[FieldIssue] = Field(description="Applicable fields with a blank value in the plan row")
    unavailable_fields: list[FieldIssue] = Field(description="Applicable fields PRISM could not check, each with the reason")
    findings: list[ActionFinding]
    actions: list[PackageAction] = Field(description="One per finding whose result is `applies`")
    sources: list[ActionSource]


class StageTiming(BaseModel):
    """One stage of a package with its planned, actual and predicted days. Days that cannot be known are null, with the reason in `note`."""
    key: str = Field(description="preparation_to_tender, tender_to_award, award_to_signing, tender_to_signing or signing_to_completion. tender_to_signing spans the two stages in the middle: the plan dates it as one")
    label: str
    status: str = Field(description="completed, in_progress or pending")
    plannedDays: int | None = Field(description="Days the procurement plan allows, from its planned dates; null when the plan has no dates for it or could not be read")
    actualDays: int | None = Field(description="Days it took; only for a stage that is over, and only when the data holds both dates")
    predictedDays: int | None = Field(description="Predicted total days for a stage that is not over; null for a stage that is over and for every stage of a package whose contract has ended")
    start: str | None = Field(description="Date the stage started or is planned to start")
    end: str | None = Field(description="Date the stage ended, or the planned or forecast end")
    note: str | None


class PlanRef(BaseModel):
    docId: str
    date: str | None
    url: str
    locatedBy: str | None = Field(description="How the package's row was found in the plan: reference, reference number, description or whole plan")


class PlanMilestone(BaseModel):
    """A milestone of the package, with its planned, actual and predicted date, and each as a number of days from the tender notice."""
    key: str = Field(description="draft_documents, notice, documents_issued, opening, evaluation (report and recommendation for award), signing or completion")
    label: str
    plannedDate: str | None = Field(description="The plan's planned date")
    actualDate: str | None = Field(description="The date it was done: the plan's Actual date, else from the notices and contracts (the award stands for the evaluation milestone); null when not done or not known")
    predictedDate: str | None = Field(description="Predicted date, only for a milestone that is not done: evaluation (the award forecast), signing and completion. Null for the others, for a package whose contract has ended, and for a stale or replaced package")
    plannedDays: int | None = Field(description="Days from the planned tender notice to the planned date; negative before it. The tender notice is day 0")
    actualDays: int | None = Field(description="Days from the actual tender notice to the actual date")
    predictedDays: int | None = Field(description="Days from the tender notice (actual, else planned) to the predicted date: the absolute day the milestone is predicted to fall on")


class PackageStageTimeline(BaseModel):
    packageId: str
    projectId: str
    asOf: str
    status: str = Field(description="The package's monitoring status: active, finished, replaced or stale")
    contractEnded: bool = Field(description="True when the contract's end date has passed: then there are no predictions, only planned and actual days")
    plan: PlanRef | None = Field(description="The procurement plan the planned days come from; null when none was read")
    stages: list[StageTiming]
    milestones: list[PlanMilestone] = Field(description="The package's milestones with planned, actual and predicted dates and days from the tender notice; only milestones with at least one of them")
    caveats: list[str]


class ProjectStageTimelines(BaseModel):
    projectId: str
    count: int
    packages: list[PackageStageTimeline]
