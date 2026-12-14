"""Request and response models. They mirror web/src/lib/api/types.ts; keep the two in step."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ProcGroup = Literal["GO", "CW", "CS", "NC"]


class Country(BaseModel):
    code: str
    name: str
    region: str


class Method(BaseModel):
    code: str
    label: str
    procGroups: list[ProcGroup]
    n: int


class ProcGroupOption(BaseModel):
    code: ProcGroup
    label: str


class Options(BaseModel):
    countries: list[Country]
    sectors: list[str]
    procGroups: list[ProcGroupOption]
    methods: list[Method]


class Citation(BaseModel):
    id: str
    docId: str
    docType: str
    title: str
    section: str
    quote: str
    url: str
    projectId: str
    projectName: str
    countryCode: str


class AssessRequest(BaseModel):
    """Describes one planned procurement package to forecast: country, procurement group, method and size."""
    countryCode: str = Field(min_length=2, description="Country of the project, as its code from GET /options (for example KE).")
    procGroup: ProcGroup = Field(description="Procurement group: GO goods, CW civil works, CS consulting services, NC non-consulting services.")
    methodCode: str = Field(min_length=1, description="Procurement method code from GET /options (for example RFB, request for bids).")
    sector: str | None = Field(default=None, description="Sector of the project, as listed by GET /options (optional).")
    estimatedValueUsd: float | None = Field(default=None, description="Estimated contract value in US dollars (optional; sharpens the forecast).")
    description: str | None = Field(default=None, max_length=2000, description="Free-text description of what is bought, used to find similar past packages (up to 2000 characters).")
    # optional bid / contract reference of the tender being planned, so the pilot can compare the prediction with the
    # actual award time when the award notice is published (docs/pilot-plan.md)
    tenderReference: str | None = Field(default=None, max_length=120, description="Bid or contract reference of the tender being planned, so a pilot can compare the forecast with the actual award time.")
    # the tracked project the package belongs to, if any: its approval date and size sharpen the model
    projectId: str | None = Field(default=None, max_length=20, description="Id of the tracked project the package belongs to, if any; its approval date and size sharpen the forecast.")
    # False: the forecast and risks without the past-experience passages, whose selection takes a model call (about 15 s
    # a package). The planning page shows no passages, so it asks without them.
    withPrecedents: bool = Field(default=True, description="True adds past-experience passages (takes a model call, about 15 seconds); false returns the forecast and risks only.")


class GoalRequest(AssessRequest):
    """Everything /assess takes, plus a target: find which methods and lots meet an award-time goal."""
    targetDays: int = Field(ge=7, le=2000, description="Goal: award within this many days of the tender notice (7 to 2000).")   # awarded within this many days of the tender notice
    maxLots: int = Field(default=4, ge=1, le=10, description="How many lots to compare, 1 to 10 (default 4).")


class TimelineBenchmark(BaseModel):
    metric: Literal["tender_to_award_days"]
    scope: str
    n: int
    median: float
    p25: float
    p75: float
    p90: float


class FlagEvidenceItem(BaseModel):
    kind: Literal["package", "report", "indicator"]
    ref: str
    label: str
    detail: str
    url: str | None = None


class Stage(BaseModel):
    key: str
    label: str
    median: float | None  # typical days for comparable packages (None: the data has no dates for this stage)
    p90: float | None
    n: int
    scope: str | None


class RiskFlag(BaseModel):
    id: str
    label: str
    level: Literal["low", "medium", "high"]
    basis: Literal["statistic", "model"]
    detail: str
    evidence: list[FlagEvidenceItem] = []
    stage: str | None = None  # the tender stage it bites on ("all": across the timeline)


class GovernanceScore(BaseModel):
    indicator: str
    year: int
    value: float


class Precedent(BaseModel):
    citation: Citation
    relevance: float
    matchedOn: list[str]
    stage: str | None = None  # tender stage of the problem it describes (procintel.prediction.stages)


class ResponseMeta(BaseModel):
    source: Literal["mock", "live"]
    generatedAt: str
    caveats: list[str]
    responseId: str  # used to attach feedback to exactly this response


class SimilarPackage(BaseModel):
    packageId: str
    projectId: str
    projectName: str
    countryCode: str
    method: str
    description: str
    tenderToAwardDays: int | None
    valueUsd: int | None
    rebid: bool


class Prediction(BaseModel):
    basis: Literal["model", "historical median"]
    days_p50: int
    days_p90: int | None = None
    p90_basis: Literal["model", "historical"] | None = None   # the model's slow case only where it beat the baseline
    p_long: float | None = None


class AssessResponse(BaseModel):
    timeline: TimelineBenchmark | None
    risks: list[RiskFlag]
    governance: list[GovernanceScore]
    wgi: list[GovernanceScore] = []  # Worldwide Governance Indicators, shown where CPIA is missing
    precedents: list[Precedent]
    similarPackages: list[SimilarPackage] = []
    prediction: Prediction | None = None
    stages: list[Stage] = []  # tender stages with typical durations, for the timeline
    meta: ResponseMeta


class AskRequest(BaseModel):
    """A question to answer from the report corpus, optionally narrowed to a country or procurement group."""
    question: str = Field(min_length=1, max_length=1000, description="The question in plain words, 1 to 1000 characters.")
    countryCode: str | None = Field(default=None, description="Only use reports about this country (code from GET /options); empty means all countries.")
    procGroup: ProcGroup | None = Field(default=None, description="Only use reports about this procurement group (GO, CW, CS or NC); empty means all.")


class AnswerSentence(BaseModel):
    text: str
    citations: list[int]


class AskFallback(BaseModel):
    """What to show when nothing answers the question directly: what was searched and what the closest passages say."""
    answer: list[AnswerSentence]
    citations: list[Citation]


class Basis(BaseModel):
    kind: Literal["passages", "assessment", "statistics", "plan", "forecast", "conversation", "message"]
    label: str
    detail: str | None = None


class Provenance(BaseModel):
    """Where an answer came from, for the card under it (procintel.answering.answer.provenance)."""
    model: str | None
    basis: list[Basis]
    kinds: dict[str, int]


class AskResponse(BaseModel):
    answer: list[AnswerSentence]
    citations: list[Citation]
    unsupported: bool
    fallback: AskFallback | None = None
    meta: ResponseMeta
    provenance: Provenance | None = None


class FeedbackRequest(BaseModel):
    """A rating on one answer, so weak answers and bad citations can be found and fixed."""
    responseId: str = Field(min_length=1, max_length=64, description="The meta.responseId of the answer being rated.")
    rating: Literal["useful", "not_useful", "bad_citation"] = Field(description="useful: the answer helped; not_useful: it did not; bad_citation: a citation does not support its sentence (then citationId is required).")
    citationId: str | None = Field(default=None, max_length=64, description="Id of the citation that is wrong; required when the rating is bad_citation.")
    comment: str | None = Field(default=None, max_length=1000, description="Optional free-text remark, up to 1000 characters.")


class FeedbackResponse(BaseModel):
    ok: bool
    feedbackId: str


class ConfigSetting(BaseModel):
    key: str
    label: str
    group: str
    type: Literal["str", "url", "json", "int", "float", "date"]
    value: str | int | float
    default: str | int | float
    editable: bool
    note: str          # what it does, in plain words (procintel.api.config_text)
    detail: str = ""   # the technical description, behind the settings page's (i) button
    min: float | None
    max: float | None


class ConfigResponse(BaseModel):
    settings: list[ConfigSetting]


class ModelKey(BaseModel):
    """An API key for one model role."""
    value: str = Field(min_length=8, max_length=512, description="The key itself, 8 to 512 characters; stored write-only and never returned.")   # write-only: never returned


class ProviderKey(BaseModel):
    """An API key shared by every model of one provider."""
    value: str = Field(min_length=8, max_length=512, description="The key itself, 8 to 512 characters; stored write-only and never returned.")   # write-only: never returned


class ModelProfileSave(BaseModel):
    """A name to save the current answer-model setup under."""
    name: str = Field(min_length=1, max_length=60, description="Model profile name, 1 to 60 characters.")


class ModelTest(BaseModel):
    """Which model role to test with one short question."""
    role: Literal["llm", "judge", "batch", "embed"] = Field(default="llm", description="llm tests the answer model, judge the model that checks answers, batch the model for background work, embed the embedding model.")


class ConfigUpdate(BaseModel):
    """New values for runtime settings."""
    values: dict[str, str | int | float] = Field(description="Setting key to new value; only editable settings are accepted and each is checked against its type and range.")
    save: bool = Field(default=False, description="True also writes the values to data/config.json so they apply again after a restart; false changes them until restart.")


class ProfileSave(BaseModel):
    """A name to save the current settings under."""
    name: str = Field(min_length=1, max_length=60, description="Profile name, 1 to 60 characters.")


class ProfileApply(BaseModel):
    """How to apply a saved settings profile."""
    save: bool = Field(default=False, description="True also writes the profile's values to data/config.json so they survive a restart.")


class CompareRequest(BaseModel):
    """Candidate settings to try without saving them."""
    values: dict[str, str | int | float] = Field(description="Setting key to the value to try; the current settings stay unchanged.")


class JobRequest(BaseModel):
    """A background job to queue."""
    kind: Literal["drift_check", "retrain", "refresh", "feedback_review"] = Field(description="Kind of job to queue: drift_check, retrain, refresh or feedback_review (GET /jobs lists every kind with its default priority).")
    reason: str = Field(default="queued from the Settings page", max_length=200, description="Why it is queued, shown in the job list (up to 200 characters).")
    priority: Literal["high", "normal", "background"] | None = Field(default=None, description="high, normal or background; empty uses the kind's registered priority.")  # default: the kind's registered priority


class JobLater(BaseModel):
    """When a job may start: in 30 minutes to 4 hours, or tonight (22:00 local time, or now if that has passed)."""
    when: Literal["30m", "1h", "2h", "4h", "tonight"] = Field(description="30m, 1h, 2h or 4h: start no earlier than that; tonight: at 22:00 local time (or now if that has passed).")


class PromptSave(BaseModel):
    """A new version of a prompt, saved as a candidate."""
    text: str = Field(min_length=1, max_length=8000, description="The prompt text, 1 to 8000 characters.")
    note: str = Field(default="", max_length=300, description="What changed and why, up to 300 characters (optional).")


class PromptActivate(BaseModel):
    """Which saved prompt version to make active."""
    version: int = Field(ge=0, description="Version number to activate; 0 is the default text shipped with the code.")


class RuleSet(BaseModel):
    """A set of pipeline rules to validate or save."""
    rules: list[dict] = Field(max_length=200, description="The rules, at most 200, each {id, on, fields, do, enabled}: on = events that trigger it, do = actions it runs; validated by the pipeline.")  # [{id, on, fields, do, enabled}], validated by procintel.pipeline.rules


class Login(BaseModel):
    """Sign-in details."""
    username: str = Field(min_length=1, max_length=60, description="Account name.")
    password: str = Field(min_length=1, max_length=200, description="Account password.")
    portal: Literal["planner", "admin"] | None = Field(default=None, description="Which sign-in page was used: planner admits planner accounts only, admin admits admins only; empty accepts either.")   # the sign-in page used; it admits only its roles


class SignUp(BaseModel):
    """A request for a planner account; an admin approves it before it can sign in."""
    username: str = Field(min_length=1, max_length=60, description="Wanted account name, 1 to 60 characters.")
    password: str = Field(min_length=1, max_length=200, description="Wanted password; it is checked for strength.")


class NewUser(BaseModel):
    """A new account created by an admin."""
    username: str = Field(min_length=1, max_length=60, description="Account name, 1 to 60 characters.")
    password: str = Field(min_length=1, max_length=200, description="Initial password; it is checked for strength.")
    role: Literal["planner", "admin"] = Field(default="planner", description="planner can plan and ask; admin can also change settings, data and users.")


class UserUpdate(BaseModel):
    """Changes to an existing account; fields left out stay as they are."""
    role: Literal["planner", "admin"] | None = Field(default=None, description="New role: planner or admin.")
    active: bool | None = Field(default=None, description="False blocks the account from signing in; true allows it again.")
    password: str | None = Field(default=None, max_length=200, description="New password, checked for strength.")


# --- planning assistant (procintel.assistant): the conversation and the plan live in the browser, each call carries both ---

class ChatMessage(BaseModel):
    """One message of the planning conversation."""
    role: Literal["user", "assistant"] = Field(description="Who wrote it: user (the planner) or assistant.")
    content: str = Field(min_length=1, max_length=2000, description="The message text, 1 to 2000 characters.")


class ChatPackage(BaseModel):
    """One procurement package in the plan being built."""
    id: str = Field(max_length=20, description="Short id of the package within the plan (up to 20 characters).")
    name: str = Field(max_length=80, description="Name of the package (up to 80 characters).")
    procGroup: ProcGroup = Field(description="Procurement group: GO goods, CW civil works, CS consulting services, NC non-consulting services.")
    methodCode: str = Field(max_length=10, description="Procurement method code (up to 10 characters, for example RFB).")
    sector: str | None = Field(default=None, description="Sector of the package (optional).")
    estimatedValueUsd: float | None = Field(default=None, description="Estimated contract value in US dollars (optional).")
    description: str | None = Field(default=None, max_length=2000, description="Free-text description of what is bought (up to 2000 characters).")
    tenderStart: str | None = Field(default=None, description="Date the tender starts, as text such as 2027-03-01 (optional).")
    after: str | None = Field(default=None, description="Id of the package this one starts after (starts once that one is awarded); empty means no dependency.")


class ChatPlan(BaseModel):
    """The procurement plan kept in the browser and sent with every message."""
    countryCode: str | None = Field(default=None, description="Country of the project (code from GET /options).")
    projectStart: str | None = Field(default=None, description="Project start date, as text such as 2027-03-01.")
    deadline: str | None = Field(default=None, description="Date by which all awards should be done, as text such as 2027-12-31.")
    packages: list[ChatPackage] = Field(default_factory=list, max_length=12, description="The packages in the plan, at most 12.")


class SummarizeRequest(BaseModel):
    """A conversation to summarize."""
    messages: list[ChatMessage] = Field(min_length=1, max_length=60, description="The conversation to summarize (1 to 60 messages).")


class PlanChatRequest(BaseModel):
    """A message to the planning assistant together with the conversation and the plan so far."""
    messages: list[ChatMessage] = Field(min_length=1, max_length=60, description="The conversation so far, ending with the planner's latest message (1 to 60 messages).")   # ends with the planner's latest message
    plan: ChatPlan = Field(default_factory=ChatPlan, description="The plan as returned by the previous call; send it back unchanged with the next message.")
    results: str = Field(default="", max_length=12000, description="The forecast or assessment the page shows, as text, so the assistant can talk about it (up to 12000 characters).")   # the plan's forecast, or an assessment, as text (the context guard counts it)
