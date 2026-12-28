"""Request bodies of the workspace API."""
from __future__ import annotations

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
Ref = Annotated[str, StringConstraints(min_length=1, max_length=200)]
Long = Annotated[str, StringConstraints(max_length=100_000)]
Tags = Annotated[list[Name], Field(max_length=50)]


class MakeTask(BaseModel):
    assignee_id: Ref | None = None
    due_date: date | None = None


class NoteCreate(BaseModel):
    body: Annotated[str, StringConstraints(min_length=1, max_length=100_000)]
    title: Name | None = None
    plan_id: Ref | None = None
    project_id: Ref | None = None
    tags: Tags = Field(default_factory=list)
    answer_id: Ref | None = None
    make_task: MakeTask | None = None


class NoteUpdate(BaseModel):
    title: Name | None = None
    body: Long | None = None
    plan_id: Ref | None = None
    tags: Tags | None = None


class TaskCreate(BaseModel):
    title: Name
    assignee_id: Ref | None = None
    due_date: date | None = None
    note_id: Ref | None = None
    plan_id: Ref | None = None


class TaskUpdate(BaseModel):
    title: Name | None = None
    status: Literal["open", "done"] | None = None
    assignee_id: Ref | None = None
    due_date: date | None = None


class ArtifactCreate(BaseModel):
    name: Name
    kind: Literal["chart", "table", "map", "graph", "metric", "text", "file"]
    plan_id: Ref | None = None
    project_id: Ref | None = None
    tags: Tags = Field(default_factory=list)
    answer_id: Ref | None = None
    block_id: Ref | None = None
    text: Long | None = None
    file_id: Ref | None = None


class BookmarkCreate(BaseModel):
    target_type: Literal["project", "contract", "supplier", "document", "lesson"]
    target_id: Ref


class SavedSearchCreate(BaseModel):
    name: Name
    query: dict


class WatchItemCreate(BaseModel):
    target_type: Literal["project", "contract", "supplier"]
    target_id: Ref
    notify: bool = False


class WatchItemUpdate(BaseModel):
    notify: bool


class DataQuery(BaseModel):
    dataset: Literal["contracts", "plans", "suppliers", "my_sources"]
    measure: Name
    group_by: Name
    period: Name | None = None
    document_ids: Annotated[list[Ref], Field(max_length=100)] | None = None


class DataViewSave(BaseModel):
    name: Name
    definition: DataQuery
    display: Literal["chart", "table", "map"]
    chart_type: Literal["bar", "stacked_bar", "line", "area", "scatter", "pie", "range"] | None = None


class SavedQueryCreate(BaseModel):
    name: Name
    definition: DataQuery


class ComparisonCreate(BaseModel):
    kind: Literal["plans", "scenarios", "suppliers", "projects", "methods"]
    item_ids: Annotated[list[Ref], Field(min_length=2, max_length=20)]
    name: Name | None = None


class PlanCreate(BaseModel):
    sector: Name
    user_role: Name
    country: Name
    project_id: Ref | None = None
    name: Name | None = None


class PlanUpdate(BaseModel):
    country: Name | None = None
    sector: Name | None = None
    target_date: date | None = None
    method: Name | None = None
    step: Literal["understand", "decide", "draft", "review"] | None = None


class SectionUpdate(BaseModel):
    content: Long | None = None
    complete: bool | None = None


class SourceItem(BaseModel):
    kind: Literal["supplier_share", "reference_prices", "method_results", "answer"]
    answer_id: Ref | None = None


class SourceLinkCreate(BaseModel):
    section: Literal["lessons", "market"]
    items: Annotated[list[SourceItem], Field(min_length=1, max_length=20)]


class ExportCreate(BaseModel):
    format: Literal["pdf", "docx", "xlsx"]


class ExtensionCreate(BaseModel):
    type: Literal["data", "model"]
    name: Name
    visibility: Literal["only_me", "my_team"]
    file_id: Ref | None = None
    connection_id: Ref | None = None
    purpose: Name | None = None


class MatchDecision(BaseModel):
    decision: Literal["same", "different"]


class RecommendationUpdate(BaseModel):
    status: Literal["done", "dismissed"]
