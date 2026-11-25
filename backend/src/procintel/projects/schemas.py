"""The shapes the project endpoints return. FastAPI turns these into the API documentation (/docs, /openapi.json), so
every field says what it holds. Dates are plain "YYYY-MM-DD" strings."""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class Country(BaseModel):
    code: str = Field(description="Two-letter World Bank country code, e.g. SB")
    name: str | None = Field(description="The World Bank's name for the country, e.g. Solomon Islands")
    region: str | None = Field(description="World Bank region, e.g. East Asia and Pacific")


class PackageCounts(BaseModel):
    """A project's procurement packages by the status the Monitoring screens give them."""
    active: int = Field(description="Procurement under way: tender open, or a contract still running")
    finished: int = Field(description="Procurement completed and the contract ended")
    stale: int = Field(description="Open far longer than comparable tenders: probably no longer live")
    replaced: int = Field(description="Re-issued under a successor package")


class ProjectFacts(BaseModel):
    """What the list and the single-project answer both say about a project."""
    projectId: str = Field(description="World Bank project id, e.g. P181295")
    name: str
    country: Country | None
    sector: str | None = Field(description="Sector as the World Bank records it; null when it has none")
    lendingInstrument: str | None = Field(description="e.g. Investment Project Financing")
    commitmentUsd: float | None = Field(description="World Bank commitment in US dollars")
    approvedOn: str | None = Field(description="Board approval date (UTC date, YYYY-MM-DD): the nearest thing to a start date")
    closingDate: str | None = Field(description="Planned closing date, extensions included (YYYY-MM-DD). It is not the actual end date of a closed project")
    status: str | None = Field(description="The World Bank's own status word. It can lag: use openToday for whether a project is still running")
    openToday: bool | None = Field(description="True when the closing date has not passed; null when the project has no closing date")
    tracked: bool = Field(description="True when the project has packages with active procurement (the Monitoring portfolio)")


class ProjectSummary(ProjectFacts):
    """A project as it appears in the list."""
    packages: PackageCounts


class ProjectList(BaseModel):
    total: int = Field(description="Projects matching the filters, before limit and offset")
    limit: int
    offset: int
    projects: list[ProjectSummary]


class DocumentRef(BaseModel):
    docId: str
    type: str | None = Field(description="e.g. Implementation Status and Results Report")
    title: str | None
    date: str | None = Field(description="Publication date (YYYY-MM-DD)")
    pdfUrl: str | None = Field(description="Link to the report as a PDF on the World Bank documents site; null when we hold none")
    textUrl: str | None = Field(description="Link to the report as plain text on the World Bank documents site; null when we hold none")


class PublishedDocument(DocumentRef):
    """A document in the project's full World Bank list."""
    pageUrl: str | None = Field(description="The document's page on the World Bank documents site; null for a document only we hold")
    held: bool = Field(description="True when we also hold this document (our search and answers can use it); false when it is only listed")


class ProjectDocuments(BaseModel):
    """Every document the World Bank has published for one project."""
    projectId: str
    total: int = Field(description="Documents matching the filter, before paging")
    limit: int
    offset: int
    heldCount: int = Field(description="How many of the matching documents we hold")
    byType: dict[str, int] = Field(description="Count of all the project's documents by type (ignores the type filter), most common first")
    complete: bool = Field(description="True when the list is the World Bank's; false when it could not be reached and only the documents we hold are listed")
    source: str
    fetchedAt: str = Field(description="When this list was read from the World Bank (UTC); it is kept for up to an hour")
    documents: list[PublishedDocument] = Field(description="Newest first")


class Procurement(BaseModel):
    packages: PackageCounts
    bidding: int = Field(description="Packages currently open for bids")
    packagesWithWarnings: int | None = Field(
        default=None, description="Active packages whose forecast carries a warning. Only with include=packages: it needs every forecast")


class ProjectDetail(ProjectFacts):
    """One project: its facts, procurement summary, latest status-report rating and reports; with include=packages,
    also every package with its forecast."""
    implementingAgency: str | None
    procurement: Procurement
    isr: dict[str, Any] | None = Field(description="Newest Implementation Status and Results Report with ratings: date, doc_id, ratings, downgrades; null when none")
    documents: list[PublishedDocument] = Field(description="Every document the World Bank has published for the project, newest first, each with its links and `held` (whether we also hold it). "
                                                           "Read from the World Bank when asked and kept for up to an hour; if it cannot be reached, only the documents we hold, with documentsComplete false")
    documentCount: int | None = Field(default=None, description="How many documents are in `documents`")
    documentsByType: dict[str, int] | None = Field(default=None, description="Count of `documents` by type, most common first")
    documentsComplete: bool | None = Field(default=None, description="True when `documents` is the World Bank's full list; false when it could not be reached and only the documents we hold are listed")
    projectUrl: str = Field(description="The project's page on the World Bank site; its procurement tab lists the notices")
    packageList: list[dict[str, Any]] | None = Field(
        default=None, description="Only with include=packages: every package, with status, phase, dates and forecast (same shape as /monitoring/projects/{id})")
