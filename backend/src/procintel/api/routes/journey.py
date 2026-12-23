"""The Procurement Specialist journey (docs/api/journey.md): rule checks, records and the signed brief for one package."""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator
from fastapi import APIRouter, File, Path, Query, Request, UploadFile
from fastapi.responses import JSONResponse, Response

from procintel.api.state import state
from procintel.journey.validators import Iso
from procintel.journey import calendar, applicability, award, bidding, bidding_source, brief, document_match, document_text, entries, evaluation, evaluation_source, evidence, findings, narrative, outcome, plan_reading, plan_rules, ppsd, ppsd_rules, ppsd_source, rule_lookup, rulepack, step_state

router = APIRouter(tags=["journey"])


@router.get("/journey/rule-pack", summary="Get the journey rule pack",
            description="""The rules the journey checks run, each with the document, edition and paragraph it comes from, the pack version, and
for each journey step the things it does not check yet.

**Who:** planner (the bearer token works).

Full guide: docs/api/journey.md""")
def get_rule_pack() -> dict:
    return rulepack.get().describe()


def _user(request: Request) -> str | None:
    user = getattr(request.state, "user", None)
    return user["username"] if user else None


PROJECT = Path(description="The World Bank project id, for example P181237")


@router.put("/journey/projects/{project_id}/ppsd", summary="Save a version of a project's PPSD record",
            description="""Save what the project's Project Procurement Strategy for Development decided, as data. Every call makes a new version (the
earlier ones stay). Each given value carries `sourceText`, the words in the document it came from; a value without them is refused.
Contracts come from the PPSD's summary table: category, estimated cost in US$, competition, selection method and so on.

**Who:** planner. **Errors:** 400 a value without source words, an unknown value, or an unreadable body.

Full guide: docs/api/journey.md""", responses={400: {"description": "A value without source words, or an unknown value"}})
def put_ppsd(body: ppsd.PpsdBody, request: Request, project_id: str = PROJECT) -> dict:
    return ppsd.save(project_id, body.model_dump(by_alias=True, exclude_none=True), _user(request))


@router.get("/journey/projects/{project_id}/ppsd", summary="Get a project's current PPSD record",
            description="""The latest version of the project's PPSD record, with its contracts and who saved it.

**Who:** planner. **Errors:** 404 no PPSD record for the project.

Full guide: docs/api/journey.md""", responses={404: {"description": "No PPSD record for the project"}})
def get_ppsd(project_id: str = PROJECT) -> dict:
    return ppsd.current(project_id) or JSONResponse({"error": "no PPSD record for this project"}, status_code=404)


@router.get("/journey/projects/{project_id}/ppsd/history", summary="List every version of a project's PPSD record",
            description="""Every saved version of the project's PPSD record, newest first.

**Who:** planner.

Full guide: docs/api/journey.md""")
def get_ppsd_history(project_id: str = PROJECT) -> dict:
    return {"versions": ppsd.history(project_id)}


@router.post("/journey/projects/{project_id}/ppsd-checks", summary="Check a project's PPSD record",
             description="""Run the PPSD rules on the project's current record: the three review routes per contract (long-form PPSD, Bank prior review, OPRC level) and what
the PPSD must contain (Early Market Engagement, Rated Criteria, local labour, a stated risk rating, weightings, its age). Each finding names its rule, the
pack version and the document, edition and paragraph. The findings replace the previous run's; decisions carry over when a finding is unchanged.

**Who:** planner. **Errors:** 404 no PPSD record for the project.

Full guide: docs/api/journey.md""", responses={404: {"description": "No PPSD record for the project"}})
def post_ppsd_checks(project_id: str = PROJECT) -> dict:
    try:
        items = ppsd_rules.run_ppsd_checks(project_id)
    except LookupError:
        return JSONResponse({"error": "no PPSD record for this project"}, status_code=404)
    return {"rulePackVersion": rulepack.get().version, "findings": items}


class Decision(BaseModel):
    decision: str
    reason: str = ""


@router.patch("/journey/findings/{finding_id}", summary="Accept, edit or reject a finding",
              description="""Record what the specialist decided about a finding: `accept`, `edit` or `reject`. A reason is needed for `edit` and `reject`. The decision is logged with
the user and the time.

**Who:** planner. **Errors:** 400 an unknown decision or no reason; 404 no such finding.

Full guide: docs/api/journey.md""", responses={400: {"description": "Unknown decision, or no reason for edit or reject"}, 404: {"description": "No such finding"}})
def patch_finding(body: Decision, request: Request, finding_id: str = Path(description="The finding id, as the checks return it")) -> dict:
    try:
        return findings.decide(finding_id, body.decision, body.reason, _user(request))
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    except LookupError:
        return JSONResponse({"error": "no such finding"}, status_code=404)


PACKAGE = Path(description="The package id, as the monitoring and project calls show it; it contains a slash")


@router.get("/journey/packages/{package_id:path}/state", summary="Get a package's journey state",
            description="""The eight journey steps for a package: each step's status (`not_started`, `in_progress`, `done`), whether it applies (`applies`, `sampled` under
post review, `not_applicable`) with the reason, and the number of findings still undecided. Pass the plan row's `reviewType` (`prior` or `post`) and `method`
(for example `RFB`, `RFQ`) so the applicability is right; without them the saved plan row is used, and failing that every step applies and the reason says the review route is not set. `reviewType` in the answer is the one used.

**Who:** planner.

Full guide: docs/api/journey.md""")
def get_state(package_id: str = PACKAGE, reviewType: str | None = Query(default=None, description="prior or post, from the plan row"),
              method: str | None = Query(default=None, description="The procurement method, for example RFB or RFQ")) -> dict:
    project = step_state.project_of(package_id)
    row = entries.get(package_id, plan_rules.STEP) or {}
    reviewType, method = reviewType or row.get("reviewType"), method or row.get("method")
    applies, status = applicability.for_package(reviewType, method), step_state.get(package_id)
    open_by_step: dict[int, int] = {}
    for f in findings.for_scope("project", project) + findings.for_scope("package", package_id):
        if f["decision"] is None and f["result"] != "pass":
            open_by_step[f["step"]] = open_by_step.get(f["step"], 0) + 1
    steps = [{"step": n, "title": applicability.TITLES[n], "status": status.get(n, {}).get("status", "not_started"),
              "applicability": applies[n]["state"], "reason": applies[n]["reason"], "openFindings": open_by_step.get(n, 0),
              "changedBy": status.get(n, {}).get("changedBy"), "changedAt": status.get(n, {}).get("changedAt")} for n in applicability.TITLES]
    return {"packageId": package_id, "projectId": project, "reviewType": reviewType, "steps": steps}


@router.get("/journey/packages/{package_id:path}/rules", summary="Look up a package's rules",
            description="""The paragraphs of the Procurement Regulations, the Bank Procedure and the PPSD guidance a specialist needs, each with the journey `steps` it belongs to, what
it `says` in plain words, `when` it applies, the document, edition, paragraph and page (`source.url` opens that page), and the PRISM `checks` that use it. `applies` is `yes`,
`no` or `depends` for this package, from the `facts` entered in steps 3 and 4 and the package's notices; a fact PRISM does not have gives `depends`, never a guess. `words` are extra
search words.

**Who:** planner.

Full guide: docs/api/journey.md""")
def get_rules(package_id: str = PACKAGE, reviewType: Literal["prior", "post"] | None = Query(default=None, description="The review route, when the plan row does not say"),
              method: str | None = Query(default=None, description="The procurement method, when no step says")) -> dict:
    return rule_lookup.run(package_id, reviewType, method)


class StepStatus(BaseModel):
    status: str


@router.put("/journey/packages/{package_id:path}/state/{step}", summary="Set a journey step's status",
            description="""Set a step's status to `not_started`, `in_progress` or `done`; the user and time are kept.

**Who:** planner. **Errors:** 400 an unknown status or step.

Full guide: docs/api/journey.md""", responses={400: {"description": "Unknown status or step"}})
def put_state(body: StepStatus, request: Request, package_id: str = PACKAGE, step: int = Path(description="The step number, 1 to 8")) -> dict:
    try:
        step_state.set(package_id, step, body.status, _user(request))
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
    return {"packageId": package_id, "step": step, "status": body.status}


class PlanLink(BaseModel):
    planRowId: str
    ppsdContractId: str | None = None


class PlanRow(BaseModel):
    id: str = Field(min_length=1, max_length=200)
    title: str | None = None
    method: str | None = None
    reviewType: str | None = None
    competition: str | None = None
    estimatedCostUsd: float | None = Field(default=None, ge=0)
    plannedDates: dict[str, Iso] = {}
    periodFrom: Iso | None = None
    periodTo: Iso | None = None
    planDate: Iso | None = None
    planVersion: Literal["initial", "update"] | None = None
    sourceText: str = ""


class PlanChecks(BaseModel):
    planRow: PlanRow


@router.get("/journey/packages/{package_id:path}/plan-links", summary="Get a package's plan links",
            description="""The confirmed links from the package's plan rows to PPSD contracts, and the contracts of the project's current PPSD that no package links to
(`unlinkedPpsdContracts`).

**Who:** planner.

Full guide: docs/api/journey.md""")
def get_plan_links(package_id: str = PACKAGE) -> dict:
    return {"links": plan_rules.get_links(package_id), "unlinkedPpsdContracts": plan_rules.unlinked_ppsd_contracts(step_state.project_of(package_id))}


@router.put("/journey/packages/{package_id:path}/plan-links", summary="Confirm a plan link",
            description="""Confirm that a plan row carries out a PPSD contract, or clear the link with `ppsdContractId: null`. Proposals come from the page; PRISM never confirms a
link by itself.

**Who:** planner. **Errors:** 400 no plan row id.

Full guide: docs/api/journey.md""", responses={400: {"description": "No plan row id"}})
def put_plan_link(body: PlanLink, request: Request, package_id: str = PACKAGE) -> dict:
    if not body.planRowId.strip():
        return JSONResponse({"error": "send planRowId"}, status_code=400)
    plan_rules.confirm_link(package_id, body.planRowId, body.ppsdContractId, _user(request))
    return {"links": plan_rules.get_links(package_id)}


@router.post("/journey/packages/{package_id:path}/plan-checks", summary="Check a plan row against its PPSD",
             description="""Check one plan row you send (`planRow`: `id`, `title`, `method`, `reviewType`, `competition`, `estimatedCostUsd`, `plannedDates`, `periodFrom`, `periodTo`,
`planDate`, `sourceText`) against the PPSD contract it is linked to, against itself (dates in order) and against comparable packages (the stage benchmark with how many
comparables it rests on). Findings replace the previous run's; decisions carry over when a finding is unchanged.

**Who:** planner. **Errors:** 400 the plan row has no `id`.

Full guide: docs/api/journey.md""", responses={400: {"description": "The plan row has no id"}})
def post_plan_checks(body: PlanChecks, request: Request, package_id: str = PACKAGE) -> dict:
    if not body.planRow.id.strip():
        return JSONResponse({"error": "the plan row needs an id"}, status_code=400)
    row = body.planRow.model_dump(exclude_none=True)
    entries.save(package_id, plan_rules.STEP, row, _user(request))
    return {"rulePackVersion": rulepack.get().version, "findings": plan_rules.run_plan_checks(package_id, row, stage_rows=plan_rules.stage_rows(package_id))}


Weekend = Literal["sat-sun", "fri-sat", "thu-fri", "fri", "sat"]


class Complaint(BaseModel):
    date: Iso
    from_: str = Field(alias="from", min_length=1)
    summary: str = Field(min_length=1)
    status: str = Field(pattern="^(open|resolved)$")

    model_config = {"populate_by_name": True}


class AwardRecord(BaseModel):
    notificationDate: Iso
    awardNotifiedDate: Iso | None = None
    contractAwardDate: Iso | None = None
    canPublishedDate: Iso | None = None
    debriefRequested: Iso | None = None
    delayedDebriefs: list[Iso] = []
    noStandstillReason: str | None = None
    holidays: list[Iso] = []
    weekend: Weekend | None = None
    complaints: list[Complaint] = []


@router.put("/journey/packages/{package_id:path}/award", summary="Save the award record and get the deadlines",
            description="""Save the award facts you know (the date of the Notification of Intention to Award, when the successful bidder was notified, the Borrower's public holidays,
delayed debriefs, complaints) and get the dates that follow: the end of the standstill period (10 Business Days), the debriefing request deadline (3) and the debrief due date (5),
and the Contract Award Notice deadline (10). Findings R-31 to R-33 flag an award inside the standstill and a notice published late. Business Days leave out the borrower
country's weekend (or the `weekend` you send) and the holidays you give; the response says what was counted.

**Who:** planner. **Errors:** 400 an unreadable date or an unknown `noStandstillReason`.

Full guide: docs/api/journey.md""", responses={400: {"description": "An unreadable date or an unknown reason"}})
def put_award(body: AwardRecord, request: Request, package_id: str = PACKAGE) -> dict:
    try:
        return award.save(package_id, _with_weekend(package_id, body.model_dump(by_alias=True, exclude_none=True)), _user(request))
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)


@router.get("/journey/packages/{package_id:path}/award", summary="Get the award record and deadlines",
            description="""The saved award record with the deadlines worked out from it and the findings.

**Who:** planner. **Errors:** 404 no award record for the package.

Full guide: docs/api/journey.md""", responses={404: {"description": "No award record"}})
def get_award(package_id: str = PACKAGE) -> dict:
    return award.get(package_id) or JSONResponse({"error": "no award record for this package"}, status_code=404)


class Deadlines(BaseModel):
    notice: Iso | None = None
    dataSheet: Iso | None = None


class Blank(BaseModel):
    text: str = Field(max_length=300)
    page: int | None = None


class ClauseSummary(BaseModel):
    standard: str | None = Field(default=None, max_length=600)
    edition: str | None = Field(default=None, pattern=r"^20\d\d-(0[1-9]|1[0-2])$")
    laterEditions: list[Annotated[str, Field(pattern=r"^20\d\d-(0[1-9]|1[0-2])$")]] = Field(default=[], max_length=30)
    clauses: list[Annotated[str, Field(max_length=20)]] = Field(default=[], max_length=300)
    count: int = Field(default=0, ge=0)
    partsNotFound: list[Annotated[str, Field(max_length=60)]] = Field(default=[], max_length=5)

    @model_validator(mode="after")
    def _has_edition(self):
        if self.standard and not self.edition:
            raise ValueError("a standard document needs its edition")
        return self


class BiddingEntry(BaseModel):
    competition: str | None = None
    noticeDate: Iso | None = None
    submissionDate: Iso | None = None
    method: str | None = None
    planMethod: str | None = None
    ratedCriteria: bool | None = None
    ratedCriteriaWeightPercent: float | None = Field(default=None, ge=0, le=100)
    envelopes: str | None = Field(default=None, pattern="^(single|two)$")
    agreedShorterWithBank: bool = False
    holidays: list[Iso] = []
    weekend: Weekend | None = None
    reference: str | None = Field(default=None, max_length=200)
    deadlines: Deadlines | None = None
    blanks: list[Blank] | None = Field(default=None, max_length=2000)
    clauses: ClauseSummary | None = None


@router.post("/journey/packages/{package_id:path}/bidding-reading", summary="Read a bidding document file",
             description="""Read a bidding document you upload (PDF, Word or text, up to 50 MB) and get step 4 filled in for the specialist to confirm. No AI model is used and nothing
is stored. `entry` holds only what the document states in the standard sentences: method, competition, envelopes, Rated Criteria and their weighting, date of issue, submission
deadline and reference. `words` gives the sentence and page of each, `deadlines` the deadline as the notice and as the Bid Data Sheet give it, `blanks` the template's blanks
left before the bidders' forms, `missing` what could not be read. `isBiddingDocument` is false when the file does not look like one. `warnings` says when the file does not seem to belong to this package.

`clauses` compares the fixed parts (Instructions to Bidders, Fraud and Corruption, General Conditions) with the Bank's Standard Procurement Document the file shares most words with:
`standard` (null when none is close), `later` editions, `parts` with how many clauses are the same, and `differences`, each with the clause, the page and both texts in pieces marked
`both` or `only`. A works document's General Conditions are the FIDIC ones, which are not held. Send `clauses.summary` with the checks.

**Who:** planner. **Errors:** 400 a type that is not read, or no readable text; 413 the file is too large.

Full guide: docs/api/journey.md""", responses={400: {"description": "Not a readable file"}, 413: {"description": "The file is too large"}})
def post_bidding_reading(package_id: str = PACKAGE, file: UploadFile = File(description="The bidding document: PDF, Word or text, up to 50 MB")) -> dict:
    content = file.file.read(bidding_source.MAX_BYTES + 1)
    if len(content) > bidding_source.MAX_BYTES:
        return JSONResponse({"error": f"the file is larger than {bidding_source.MAX_BYTES // 2**20} MB"}, status_code=413)
    try:
        return _matched(bidding_source.from_file(file.filename or "", content), file.filename or "", content, package_id)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)


@router.post("/journey/packages/{package_id:path}/bidding-checks", summary="Check the bidding document facts",
             description="""Check the facts of a bidding document that need only dates and a few answers: the bidding period against the 30-Business-Day minimum for open
international competition (unless agreed shorter with the Bank); Rated Criteria, their envelopes and weighting; the method, competition and reference against the plan row saved in
step 3 and the package; the envelopes and weighting against the linked PPSD contract; the two places a submission deadline stands; the template's blanks; and the fixed clauses and
edition against the Bank's standard document (`clauses`, the summary the reading gives). A comparison runs only when both sides are known. The response lists what is **not** checked.

**Who:** planner. **Errors:** 400 an unreadable date.

Full guide: docs/api/journey.md""", responses={400: {"description": "An unreadable date or unknown envelope value"}})
def post_bidding_checks(body: BiddingEntry, request: Request, package_id: str = PACKAGE) -> dict:
    entry = _with_weekend(package_id, body.model_dump(exclude_none=True))
    entries.save(package_id, bidding.STEP, entry, _user(request))
    return bidding.run(package_id, entry)


class EvaluationFacts(BaseModel):
    bidsReceived: int | None = Field(default=None, ge=0)
    evaluationReportDate: Iso | None = None
    noaDate: Iso | None = None
    awardDate: Iso | None = None
    recommendedAmountUsd: float | None = Field(default=None, ge=0)
    recommendedAmount: float | None = Field(default=None, ge=0)
    recommendedCurrency: str | None = Field(default=None, pattern="^[A-Z]{3}$")
    submissionDate: Iso | None = None
    openingDate: Iso | None = None
    technicalResultsDate: Iso | None = None
    financialOpeningDate: Iso | None = None
    bidValidUntil: Iso | None = None
    method: str | None = Field(default=None, max_length=200)
    reference: str | None = Field(default=None, max_length=200)
    holidays: list[Iso] = []
    weekend: Weekend | None = None


@router.post("/journey/packages/{package_id:path}/evaluation-reading", summary="Read an evaluation report file",
             description="""Read an evaluation report you upload (PDF, Word or text, up to 50 MB) and get step 5 filled in for the specialist to confirm. It reads the labels of the Bank's
Procurement Evaluation Report template (May 2024) and of the older Standard Bid Evaluation Form. No AI model is used, nothing is stored, and **no bidder is named** in the
response. `entry` holds the facts found, `words` the label, value and page of each, `missing` what could not be read. `isEvaluationReport` is false when the file does not look like one. `warnings` says when the file does not seem to belong to this package.

**Who:** planner. **Errors:** 400 a type that is not read, or no readable text; 413 the file is too large.

Full guide: docs/api/journey.md""", responses={400: {"description": "Not a readable file"}, 413: {"description": "The file is too large"}})
def post_evaluation_reading(package_id: str = PACKAGE, file: UploadFile = File(description="The evaluation report: PDF, Word or text, up to 50 MB")) -> dict:
    content = file.file.read(evaluation_source.MAX_BYTES + 1)
    if len(content) > evaluation_source.MAX_BYTES:
        return JSONResponse({"error": f"the file is larger than {evaluation_source.MAX_BYTES // 2**20} MB"}, status_code=413)
    try:
        return _matched(evaluation_source.from_file(file.filename or "", content), file.filename or "", content, package_id)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)


@router.put("/journey/packages/{package_id:path}/evaluation", summary="Save the evaluation report facts",
            description="""Save the key facts of the evaluation report as the specialist reads them: bids received, the dates of the evaluation report, the notification of intention
to award and the contract award, the submission deadline and openings, the date the bids are valid until, and the recommended amount in US$ or in its own currency. No field
names a bidder.

**Who:** planner. **Errors:** 400 an unreadable date or a negative number.

Full guide: docs/api/journey.md""", responses={400: {"description": "An unreadable date or a negative number"}})
def put_evaluation(body: EvaluationFacts, request: Request, package_id: str = PACKAGE) -> dict:
    saved = evaluation.save(package_id, _with_weekend(package_id, body.model_dump(exclude_none=True)), _user(request))
    return saved | {"businessDays": calendar.describe(saved)}


@router.get("/journey/packages/{package_id:path}/evaluation", summary="Get the saved evaluation facts",
            description="""The evaluation report facts saved for the package.

**Who:** planner. **Errors:** 404 nothing saved yet.

Full guide: docs/api/journey.md""", responses={404: {"description": "Nothing saved yet"}})
def get_evaluation(package_id: str = PACKAGE) -> dict:
    return evaluation.get(package_id) or JSONResponse({"error": "no evaluation facts saved for this package"}, status_code=404)


@router.post("/journey/packages/{package_id:path}/evaluation-checks", summary="Check the evaluation report facts",
             description="""Check the saved facts: the dates are in order; the bids were opened at the deadline, and the financial envelopes ten Business Days after the technical results; the
award is inside the bid validity; the submission deadline and method match the bidding document of step 4; the bid count against the award notice and, as context only, against
comparable packages; and the entered amount and award date against the World Bank award record, with any conflict shown as the two values side by side. PRISM never ranks bidders or makes adverse findings about them.

**Who:** planner. **Errors:** 404 no evaluation facts saved yet.

Full guide: docs/api/journey.md""", responses={404: {"description": "No evaluation facts saved yet"}})
def post_evaluation_checks(package_id: str = PACKAGE) -> dict:
    return evaluation.run(package_id, comparables_fn=_comparables) or JSONResponse({"error": "save the evaluation facts first"}, status_code=404)


class BriefDraft(BaseModel):
    narrative: list[dict] = []
    writeNarrative: bool = Field(default=False, description="Write the narrative from the package's records; takes several seconds with a language model")
    keepNarrative: list[int] | None = Field(default=None, description="Keep only these sentences of the current draft's narrative, numbered from 0")


class BriefSign(BaseModel):
    version: int
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    timeZone: str | None = Field(default=None, max_length=64, description="The signer's time zone, such as Africa/Nairobi, used to date the signature; without it the date is UTC")


@router.post("/journey/packages/{package_id:path}/brief/sign", summary="Sign and lock a planning brief",
             description="""Sign a draft version of the planning brief. Signing needs the specialist's `name`; it records that name, the account that signed, when, and a hash of the content, and locks that version: it never changes, and a later
draft is the next version. The signature is a record that the specialist confirmed this content, not an approval or a clearance. It is refused (409) while a finding is
undecided, the project has no PPSD record, a review route could not be checked for lack of a risk rating, or the draft no longer matches the findings (`blockers` lists them).

**Who:** planner. **Errors:** 404 no such version; 409 blockers or already signed.

Full guide: docs/api/journey.md""", responses={404: {"description": "No such version"}, 409: {"description": "Blockers, or already signed"}})
def post_brief_sign(body: BriefSign, request: Request, package_id: str = PACKAGE) -> dict:
    try:
        return brief.sign(package_id, body.version, _user(request), body.name, body.timeZone)
    except LookupError:
        return JSONResponse({"error": "no such version of the brief"}, status_code=404)
    except brief.AlreadySigned as e:
        return JSONResponse({"error": str(e), "blockers": [str(e)]}, status_code=409)
    except brief.Blocked as e:
        return JSONResponse({"error": "the brief cannot be signed yet", "blockers": e.blockers}, status_code=409)


@router.post("/journey/packages/{package_id:path}/brief", summary="Draft the planning brief",
             description="""Assemble the planning brief from the findings the specialist accepted or edited, each line with the document, edition and paragraph it comes from, plus
the PPSD record used, the data cut-off and what is not checked. With `writeNarrative` the brief gets a narrative: sentences written from the package's own records (the
check counts, every confirmed finding that needs attention, comparable packages, past reports, recorded outcomes of similar packages), stated word for word, each with its
`sources`; no language model writes any of it, and `narrativeNote` says so. `keepNarrative` takes sentences out of the current draft. `narrative` sentences sent in are kept only when they carry a source. If the latest version is signed,
the draft is the next version; otherwise it replaces the current draft. A draft lists its `blockers`: what stands in the way of signing it.

**Who:** planner.

Full guide: docs/api/journey.md""", responses={409: {"description": "`keepNarrative` on a signed version"}})
def post_brief(request: Request, body: BriefDraft | None = None, package_id: str = PACKAGE) -> dict:
    body = body or BriefDraft()
    told, note = body.narrative, None
    if body.keepNarrative is not None:
        try:
            told, note = brief.keep_sentences(package_id, body.keepNarrative)
        except brief.AlreadySigned as e:
            return JSONResponse({"error": str(e)}, status_code=409)
    elif body.writeNarrative:
        try:
            comparables = _comparables(package_id)
        except Exception:   # the records are not there: the narrative does without them
            comparables = None
        written = narrative.write(narrative.facts(package_id, _package(package_id), comparables, _lessons(package_id), _cases(package_id)))
        told, note = written["sentences"], written["note"]
    return brief.draft(package_id, _user(request), told, note)


@router.get("/journey/packages/{package_id:path}/brief/export", summary="Download the planning brief",
            description="""The latest version of the brief (or `version`) as a Word file, with every line's source and the signature if it is signed.

**Who:** planner. **Errors:** 404 no brief.

Full guide: docs/api/journey.md""", responses={404: {"description": "No brief for the package"}})
def get_brief_export(package_id: str = PACKAGE, version: int | None = Query(default=None, description="A version number; the latest when omitted")):
    from procintel.reports import word
    record = brief.get(package_id, version)
    if record is None:
        return JSONResponse({"error": "no brief for this package"}, status_code=404)
    return Response(word.brief_docx(record), media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    headers={"Content-Disposition": f'attachment; filename="planning-brief-v{record["version"]}.docx"'})


@router.get("/journey/packages/{package_id:path}/brief", summary="Get the planning brief",
            description="""The latest version of the planning brief (or `version`), with its lines, sources, status, signature and, for a draft, its `blockers`.

**Who:** planner. **Errors:** 404 no brief.

Full guide: docs/api/journey.md""", responses={404: {"description": "No brief for the package"}})
def get_brief(package_id: str = PACKAGE, version: int | None = Query(default=None, description="A version number; the latest when omitted")) -> dict:
    return brief.get(package_id, version) or JSONResponse({"error": "no brief for this package"}, status_code=404)


@router.put("/journey/packages/{package_id:path}/outcome", summary="Save the outcome of a package",
            description="""Save planned against actual dates per milestone (`milestones`: `name`, `planned`, `actual`) and the interventions taken (`interventions`: `date`, `what`, `result`).
The response adds `varianceDays` per milestone (actual minus planned, empty when either date is missing) and keeps the benchmark in force when it was saved, so the case can be
compared later. `timing` compares the time from "Tender notice" to "Contract award" with the plan and that benchmark, and `labels` files the case under its PPSD contract,
plan row, signed brief, kind of purchase, method and country, so the evidence pack of a similar package shows it. Saving again replaces the record.

**Who:** planner. **Errors:** 400 an unreadable date or an intervention without `what` or `result`.

Full guide: docs/api/journey.md""", responses={400: {"description": "An unreadable date, or an intervention without what or result"}})
def put_outcome(body: dict, request: Request, package_id: str = PACKAGE) -> dict:
    bench = None
    rows = plan_rules.stage_rows(package_id)
    row = next((r for r in rows or [] if r["key"] == "bidding" and r.get("median") is not None), None)
    if row:
        bench = {"medianDays": round(row["median"]), "n": row["n"], "scope": row["scope"],
                 "p90Days": round(row["p90"]) if row.get("p90") is not None else None}
    try:
        return outcome.save(package_id, body, _user(request), benchmark=bench, labels=outcome.labels(package_id, _package(package_id)))
    except ValueError as e:
        return JSONResponse({"error": str(e)[:500]}, status_code=400)


@router.get("/journey/packages/{package_id:path}/outcome/suggestion", summary="Get dates to start an outcome from",
            description="""Planned and actual dates per milestone, each with where it was read: the plan row checked in step 3 and the award entered in step 6 first, then the Bank's
notices and award records and the published plan. `notes` says where two sources give different actual dates, or that no published plan could be read. Nothing is saved: the
specialist confirms the dates. The first call for a plan takes some seconds.

**Who:** planner.

Full guide: docs/api/journey.md""")
def get_outcome_suggestion(package_id: str = PACKAGE) -> dict:
    return outcome.suggest(package_id, _package(package_id))


@router.get("/journey/packages/{package_id:path}/outcome", summary="Get the saved outcome of a package",
            description="""The outcome saved for the package, with the variance of each milestone and the benchmark kept at the time.

**Who:** planner. **Errors:** 404 nothing saved yet.

Full guide: docs/api/journey.md""", responses={404: {"description": "Nothing saved yet"}})
def get_outcome(package_id: str = PACKAGE) -> dict:
    return outcome.get(package_id) or JSONResponse({"error": "no outcome saved for this package"}, status_code=404)


@router.post("/journey/feedback", summary="Rate a finding or a brief",
             description="""Say whether a finding or a planning brief was useful (`rating`: `useful` or `not_useful`, with an optional `comment`). `targetKind` is `finding` or `brief`;
`targetId` is the finding id, or `PACKAGE_ID#VERSION` for a brief.

**Who:** planner. **Errors:** 400 an unknown kind or rating.

Full guide: docs/api/journey.md""", responses={400: {"description": "An unknown kind or rating"}})
def post_feedback(body: dict, request: Request) -> dict:
    try:
        return outcome.rate(body, _user(request))
    except ValueError as e:
        return JSONResponse({"error": "invalid rating", "detail": str(e)[:500]}, status_code=400)


def _with_weekend(package_id: str, record: dict) -> dict:
    """The record with its weekend: the one the specialist chose, or else the borrower country's."""
    return record if record.get("weekend") else record | {"weekend": calendar.weekend_for(_identity(package_id)[1])}


def _identity(package_id: str) -> tuple[str | None, str | None]:
    """(project name, country) of a package, or of a project when the id has no package part; None where the records are not there."""
    from procintel.core import db
    try:
        con = db.connect(read_only=True)
        try:
            row = con.execute("SELECT p.name, c.name FROM project p LEFT JOIN country c USING (country_code) WHERE p.project_id = ?", [package_id.split("/")[0]]).fetchone()
        finally:
            con.close()
    except Exception:   # no data yet
        row = None
    return (row[0], row[1]) if row else (None, None)


def _matched(reading: dict, filename: str, content: bytes, package_id: str) -> dict:
    """The reading with `warnings` when the file does not look like it belongs to the package (or project)."""
    name, country = _identity(package_id)
    pages = document_text.pages_of(filename, content)
    reference = (reading.get("entry") or {}).get("reference")
    return reading | {"warnings": document_match.check(pages, package_id=package_id, project_name=name, country=country, reference=reference)}


def _comparables(package_id: str) -> list[dict] | None:
    from procintel.packages import catalog
    pkg = catalog.get_package(package_id, state().similar, evidence.MIN_COMPARABLES)
    return None if pkg is None else pkg["comparables"]


def _package(package_id: str) -> dict | None:
    """The package as the Bank's records have it, with its country; None when it or the data is not there."""
    from procintel.core import db
    from procintel.monitoring import views
    from procintel.packages import catalog
    try:
        base = views.package(package_id)
        if base is None:
            return None
        con = db.connect(read_only=True)
        try:
            return {**base, "country": catalog._facts(con, package_id)["country"]}
        finally:
            con.close()
    except Exception:   # no data yet
        return None


def _visible(package_ids: list[str]) -> set[str]:
    """Those of the packages the caller may see: the data scope applies to the records database, not to the journey's own."""
    from procintel.core import db
    try:
        con = db.connect(read_only=True)
        try:
            return {r[0] for r in con.execute("SELECT package_id FROM package WHERE package_id IN (SELECT unnest(?))", [package_ids]).fetchall()}
        finally:
            con.close()
    except Exception:   # no data yet
        return set()


def _cases(package_id: str) -> list[dict]:
    return outcome.cases(package_id, outcome.labels(package_id, _package(package_id)), _visible)


def _lessons(package_id: str) -> list[dict] | None:
    try:
        from procintel.api.routes.assess import assessment
        from procintel.packages import lessons
        out = lessons.risks_and_lessons(package_id, assessment)
        return None if out is None else out["lessons"]
    except Exception:   # no language model or no data yet: the pack says lessons are unavailable
        return None


@router.get("/journey/packages/{package_id:path}/evidence-pack/export", summary="Download the evidence pack",
            description="""The evidence pack as a Word file: comparable procurements, lessons with their citations and the data gaps.

**Who:** planner. **Errors:** 404 no such package.

Full guide: docs/api/journey.md""", responses={404: {"description": "No such package"}})
def get_evidence_pack_export(package_id: str = PACKAGE):
    from procintel.reports import word
    out = evidence.pack(package_id, _comparables, _lessons, _cases)
    if out is None:
        return JSONResponse({"error": "no such package"}, status_code=404)
    return Response(word.evidence_pack_docx(out), media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    headers={"Content-Disposition": 'attachment; filename="evidence-pack.docx"'})


@router.get("/journey/packages/{package_id:path}/evidence-pack", summary="Get the evidence pack for a package",
            description="""Step 1 of the journey: comparable procurements (method, duration, value), lessons from past reports with their citations (a lesson without one is marked
`cited: false`), `cases` (the recorded outcomes of similar packages: how long they took against the benchmark, what was done and what came of it), and the gaps stated plainly: fewer than 10 comparables, comparables with no timed period, comparables whose number of bids is not known (`bidsReceived` null), no PPSD record, lessons unavailable. Lessons take
several seconds: a language model picks them. `lessons=false` answers without them (`lessonsPending: true`), so a screen can show the rest first.

**Who:** planner. **Errors:** 404 no such package.

Full guide: docs/api/journey.md""", responses={404: {"description": "No such package"}})
def get_evidence_pack(package_id: str = PACKAGE,
                      lessons: bool = Query(True, description="false: answer without the lessons, which wait on a language model")) -> dict:
    return evidence.pack(package_id, _comparables, _lessons if lessons else None, _cases) or JSONResponse({"error": "no such package"}, status_code=404)


@router.get("/journey/findings", summary="List stored findings",
            description="""The findings stored for a project (`scope=project`, the PPSD checks) or a package (`scope=package`, steps 3 to 6), optionally for one `step`, in the order the rules
made them, with the specialist's decisions.

**Who:** planner. **Errors:** 400 an unknown scope.

Full guide: docs/api/journey.md""", responses={400: {"description": "An unknown scope"}})
def get_findings(scope: str = Query(description="project or package"), id: str = Query(description="The project id or the package id"),
                 step: int | None = Query(default=None, description="Only this step, 1 to 8")) -> dict:
    if scope not in ("project", "package"):
        return JSONResponse({"error": "scope must be project or package"}, status_code=400)
    return {"findings": findings.for_scope(scope, id, step)}


@router.get("/journey/packages/{package_id:path}/entries/{step}", summary="Get what was entered in a step",
            description="""What the specialist last sent to a step's checks: `3` the plan row, `4` the bidding document facts. The page fills its form from it, so nothing is lost on a reload.

**Who:** planner. **Errors:** 404 nothing entered for that step.

Full guide: docs/api/journey.md""", responses={404: {"description": "Nothing entered for that step"}})
def get_entry(package_id: str = PACKAGE, step: int = Path(description="The step number: 3 or 4")) -> dict:
    entry = entries.get(package_id, step)
    return {"step": step, "entry": entry} if entry is not None else JSONResponse({"error": "nothing entered for this step"}, status_code=404)


@router.get("/journey/packages/{package_id:path}/plan-row", summary="Read the package's published plan row",
            description="""The package's row in the project's latest published procurement plan, ready for `POST plan-checks`: `planRow`, the `words` each value was read from with its column,
what is `missing` and why, the plan it came from, its `status` and whether the package is `cancelled`. Read from the plan's table by position, without a language model;
a blank or an unknown word is left out, never guessed. The specialist confirms it before running the checks. The first call for a plan takes some seconds.

**Who:** planner. **Errors:** 404 the package is not in the latest plan; 409 the plan has several different rows for it; 422 no readable published plan.

Full guide: docs/api/journey.md""", responses={404: {"description": "Not in the latest plan"}, 409: {"description": "Several different rows"}, 422: {"description": "No readable published plan"}})
def get_plan_row(package_id: str = PACKAGE) -> dict:
    try:
        return plan_reading.read(package_id)
    except plan_reading.PlanUnavailable as e:
        return JSONResponse({"error": str(e)}, status_code=422)
    except LookupError:
        return JSONResponse({"error": "this package is not in the project's latest published procurement plan"}, status_code=404)
    except plan_reading.Ambiguous as e:
        return JSONResponse({"error": str(e)}, status_code=409)


@router.get("/journey/projects/{project_id}/ppsd-reading", summary="Read the project's published PPSD",
            description="""What the PPSD published with the project's latest procurement plan states, for the specialist to confirm: `record` (the procurement risk rating with its sentence, the
contracts of the summary table with their row, the form, a date printed on the cover), `passages` to choose from where a judgement is needed (Early Market Engagement, local
labour, Rated Criteria), and what is `missing` and why. Read directly, without a language model; nothing is saved. A cost in another currency is not copied into US$, and a printed
grand total that does not match its rows is reported.

**Who:** planner. **Errors:** 404 no published PPSD was found (most projects do not publish one: send the file instead).

Full guide: docs/api/journey.md""", responses={404: {"description": "No published PPSD"}})
def get_ppsd_reading(project_id: str = PROJECT) -> dict:
    try:
        return ppsd_source.published(project_id)
    except LookupError as e:
        return JSONResponse({"error": str(e.args[0])}, status_code=404)


@router.post("/journey/projects/{project_id}/ppsd-reading", summary="Read a PPSD file",
             description="""The same reading for a file you send as `file` (PDF, Word or text, up to 50 MB). `isPpsd` is false when the document does not look like a PPSD. `warnings` says when it does not seem to be this project's. The file is read on
this server and not kept, and nothing is saved until you save the record.

**Who:** planner. **Errors:** 400 a type that is not read or no readable text; 413 the file is too large.

Full guide: docs/api/journey.md""", responses={400: {"description": "Not a readable file"}, 413: {"description": "The file is too large"}})
def post_ppsd_reading(project_id: str = PROJECT, file: UploadFile = File(description="The PPSD: PDF, Word or text, up to 50 MB")) -> dict:
    content = file.file.read(ppsd_source.MAX_BYTES + 1)
    if len(content) > ppsd_source.MAX_BYTES:
        return JSONResponse({"error": f"the file is larger than {ppsd_source.MAX_BYTES // 2**20} MB"}, status_code=413)
    try:
        return _matched(ppsd_source.from_file(file.filename or "", content), file.filename or "", content, project_id)
    except ValueError as e:
        return JSONResponse({"error": str(e)}, status_code=400)
