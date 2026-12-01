"""The shapes of the timeline prediction endpoint (they become the API description, so every field says what it holds)."""
from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

from procintel.api.schemas import ProcGroup


class TimelineRequest(BaseModel):
    """A package you are planning: what it is and, optionally, when its tender will start."""
    countryCode: str = Field(min_length=2, description="Two-letter World Bank country code, e.g. KE")
    procGroup: ProcGroup = Field(description="GO goods, CW civil works, CS consulting services or NC non-consulting services")
    methodCode: str = Field(min_length=1, description="Procurement method code, e.g. RFB (see GET /v1/options)")
    sector: str | None = Field(default=None, description="Sector as GET /v1/options lists it; sharpens the prediction")
    estimatedValueUsd: float | None = Field(default=None, description="Estimated contract value in US dollars; sharpens the prediction")
    description: str | None = Field(default=None, max_length=2000, description="What is bought, in a sentence or two; used to find similar past packages")
    projectId: str | None = Field(default=None, max_length=20, description="The project the package belongs to, if it is a tracked one: its approval date and size sharpen the prediction")
    plannedTenderStart: date | None = Field(default=None, description="When the tender notice is planned (YYYY-MM-DD). With it the answer gives dates; without it only durations")


class Award(BaseModel):
    typicalDays: int | None = Field(description="Predicted days from tender notice to award (the median)")
    slowDays: int | None = Field(description="The slow case: how long the slowest tenth of comparable packages took")
    chanceOver180Days: float | None = Field(description="The model's chance (0 to 1) that the award takes more than 180 days; null when there is no model for this package")
    basis: Literal["model", "historical"] = Field(description="model: the trained model's forecast for this package; historical: the median of comparable past packages")
    slowBasis: str | None = Field(description="Where the slow case comes from, e.g. historical")


class Comparable(BaseModel):
    scope: str = Field(description="What comparable meant, e.g. Civil Works via RFB")
    n: int = Field(description="How many past packages the figures rest on")
    median: float
    p25: float = Field(description="A quarter of them took no longer than this many days")
    p75: float
    p90: float = Field(description="9 in 10 took no longer than this many days")


class Stage(BaseModel):
    key: str = Field(description="plan, bidding, signing or contract")
    label: str
    typicalDays: float | None = Field(description="Typical length in days (the median of comparable past packages); null when there is no data (the planning stage is not timed)")
    slowDays: float | None = Field(description="The slow case, 9 in 10 (the 90th percentile)")
    n: int = Field(description="How many past packages the figures rest on")
    scope: str | None


class Milestone(BaseModel):
    name: str = Field(description="Tender notice, Award, Contract signed or Contract end")
    typicalDate: date | None = Field(description="Typical date; null without plannedTenderStart")
    slowDate: date | None = Field(description="Slow case: the award takes as long as 9 in 10 comparable ones, later stages take their typical time")


class TimelinePrediction(BaseModel):
    """The predicted timeline. It is a statistic over past packages, not a promise: show the caveats."""
    plannedTenderStart: date | None
    award: Award | None = Field(description="Null when there are no comparable past packages")
    comparable: Comparable | None = Field(description="The past packages the prediction is compared with")
    stages: list[Stage] = Field(description="The four stages of a procurement with their typical and slow lengths")
    milestones: list[Milestone] = Field(description="Dates, only when plannedTenderStart is given")
    caveats: list[str] = Field(description="Plain sentences to show with the answer")
