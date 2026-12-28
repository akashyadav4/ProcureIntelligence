"""The shapes the project endpoints return. Dates are plain "YYYY-MM-DD" strings."""
from __future__ import annotations

from pydantic import BaseModel, Field


class Country(BaseModel):
    code: str = Field(description="Two-letter country code, e.g. KE")
    name: str | None
    region: str | None = Field(description="World Bank region")


class Theme(BaseModel):
    name: str
    level: int = Field(description="1 is the broadest")
    sharePercent: float | None


class Project(BaseModel):
    projectId: str = Field(description="World Bank project id, e.g. P156634")
    name: str | None
    country: Country | None
    sector: str | None = Field(description="The sector with the largest share")
    lendingInstrument: str | None
    commitmentUsd: float | None = Field(description="World Bank commitment in US dollars")
    approvedOn: str | None = Field(description="Board approval date")
    closingDate: str | None = Field(description="Planned closing date")
    status: str | None = Field(description="The World Bank's status word. It can lag: use openToday")
    openToday: bool | None = Field(description="True when the closing date has not passed; null without a closing date")
    implementingAgency: str | None
    projectUrl: str
    themes: list[Theme] = Field(default_factory=list)
    teamLeads: list[str] = Field(default_factory=list, description="Names only")


class ProjectSummary(BaseModel):
    id: str
    name: str
    country: str
    sector: str
    status: str


class ProjectList(BaseModel):
    total: int = Field(description="Projects matching the filters, before limit and offset")
    limit: int
    offset: int
    projects: list[Project]
    items: list[ProjectSummary] = Field(default_factory=list, description="The same page, in short form")
    next_cursor: str | None = None
