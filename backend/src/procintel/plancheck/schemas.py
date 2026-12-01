"""The shapes the plan-check endpoints return (they become the API description, so every field says what it holds)."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class Checklist(BaseModel):
    id: str = Field(description="The check's id, e.g. scope-clarity; use it in the checks form field to run only some checks")
    name: str = Field(description="Short name shown as the row title, e.g. Scope clarity")
    question: str = Field(description="The question the check asks, e.g. Is it clear what the government needs to buy?")
    uses_history: Literal["schedule", "method"] | None = Field(description="What past-package comparison it uses, if any")


class ChecklistResponse(BaseModel):
    version: str = Field(description="The shipped checklist's version")
    checks: list[Checklist]
    overrides: str | None = Field(description="Why plan_checks.json in the data folder was ignored, or null when it is fine or absent")


class Evidence(BaseModel):
    kind: Literal["plan", "history"] = Field(description="plan: words from the plan; history: a comparison with past packages")
    quote: str | None = Field(default=None, description="plan evidence: the exact words, found in the plan")
    page: int | None = Field(default=None, description="plan evidence: the page, when the plan is a multi-page PDF and the words were found on one")
    fact: str | None = Field(default=None, description="history evidence: the fact's id, e.g. H1; its text is in history")
    text: str | None = Field(default=None, description="history evidence: the fact as stated")


class CheckResult(BaseModel):
    id: str
    name: str
    question: str
    result: Literal["Pass", "Flag", "Not checkable"] = Field(description="Pass: clearly met, with evidence. Flag: present but falls short or looks unrealistic. Not checkable: the plan lacks what is needed to judge")
    reason: str = Field(description="One or two plain sentences for the specialist")
    evidence: list[Evidence] = Field(description="What the result rests on. A Pass always has some")


class PlanInfo(BaseModel):
    filename: str | None
    format: str = Field(description="The file's format, or text for pasted text")
    characters: int
    locatedBy: str | None = Field(description="How the package was found in the plan: whole plan (small enough to read whole), reference, reference number or description; null when it was not found")
    rowsFound: int = Field(description="Stretches of the plan that mention the package")


class ExtractedField(BaseModel):
    value: str | float | None = Field(description="What the plan says; null when it does not say or the words could not be found in the plan")
    quote: str = Field(description="The words in the plan it was taken from")


class PlanCheckSummary(BaseModel):
    passed: int = Field(alias="pass")
    flag: int
    notCheckable: int
    model_config = {"populate_by_name": True}


class HistoryFact(BaseModel):
    id: str
    kind: Literal["schedule", "method"]
    text: str


class ComparableRef(BaseModel):
    packageId: str
    reason: str = Field(description="Why it is comparable")
    tenderToAwardDays: int | None


class PlanCheckResult(BaseModel):
    """The review of a plan for one package. It is an aid: the Bank procurement specialist checks the evidence and decides."""
    packageId: str
    plan: PlanInfo
    extracted: dict[str, ExtractedField] = Field(description="Every field the plan check looks for, by name (category, method, estimatedAmount, reviewType, the planned dates, ...)")
    missing: list[str] = Field(description="Required facts the plan does not state: category, method, estimatedAmount, reviewType, plannedDates")
    checks: list[CheckResult]
    summary: PlanCheckSummary
    history: list[HistoryFact] = Field(description="The comparisons with past packages that checks cite")
    comparables: list[ComparableRef] = Field(description="Comparable packages (the same as GET /packages/{id}) that the history rests on")
    caveats: list[str] = Field(description="Plain sentences to show with the result")
