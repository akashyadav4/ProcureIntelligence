// The specialist journey: types, readers and the small rules the panels share. Relative imports only: node --test does not resolve "@/".
import { z } from "zod";

export const stepTitles = ["Support the PPSD", "Review the PPSD", "Clear the Procurement Plan", "Prior review of bidding documents",
  "Review the evaluation report", "Award, standstill and complaints", "Sign the planning brief", "Learn from the outcome"] as const;

export type StepState = "not_started" | "in_progress" | "done" | "not_applicable" | "sampled";

export type Finding = {
  id: string;
  ruleId: string;
  result: "pass" | "flag" | "not_checkable";
  message: string;
  values: Record<string, unknown>;
  source: { document: string; edition: string; paragraph: string; effective?: string };
  action: string;
  subject: string;
  decision?: "accept" | "edit" | "reject" | null;
  reason?: string | null;
  step?: number;
};

const stateSchema = z.object({
  packageId: z.string(),
  projectId: z.string(),
  /** The review route the backend used: the one asked for, else the saved plan row's. */
  reviewType: z.string().nullish(),
  steps: z.array(z.object({
    step: z.number().int().min(1).max(8),
    title: z.string(),
    status: z.enum(["not_started", "in_progress", "done"]),
    applicability: z.enum(["applies", "not_applicable", "sampled"]),
    reason: z.string(),
    openFindings: z.number().int().min(0),
    changedBy: z.string().nullable(),
    changedAt: z.string().nullable(),
  })).length(8),
});

export type JourneyState = z.infer<typeof stateSchema>;

export function readJourneyState(value: unknown): JourneyState {
  return stateSchema.parse(value);
}

export type RailStep = { step: number; title: string; status: StepState; openFindings: number; reason?: string };

/** The eight steps for the rail. A step that does not apply, or is only sampled, shows that instead of the progress recorded for it. */
export function railSteps(state: JourneyState): RailStep[] {
  return [...state.steps].sort((a, b) => a.step - b.step).map(({ step, title, status, applicability, reason, openFindings }) => ({
    step, title, openFindings, reason: reason || undefined,
    status: applicability === "applies" ? status : applicability,
  }));
}

export function isOpen(finding: Finding): boolean {
  return !finding.decision && finding.result !== "pass";
}

export function openFindingCount(findings: Finding[]): number {
  return findings.filter(isOpen).length;
}

// ---- Step 2: the PPSD record form ----

export type Risk = "low" | "moderate" | "substantial" | "high";
export type Category = "works" | "goods" | "non_consulting" | "consulting_firm" | "consulting_individual" | "un_agency";
type Sourced<T extends string> = { value: T | ""; sourceText: string };

export type ContractForm = {
  title: string; category: Category | ""; estimatedCostUsd: string; riskRating: Risk | ""; bankOversight: "" | "prior" | "post";
  competition: "" | "international" | "national" | "open" | "limited" | "direct"; selectionMethod: string; evaluationMethod: string;
  envelopes: "" | "single" | "two"; ratedCriteriaWeightPercent: string; exemption: "" | "pharmaceutical" | "vaccine" | "commodity";
  justification: string; lowValueLowRisk: boolean; sourceText: string;
};

export type PpsdForm = {
  form: "short" | "long"; documentDate: string;
  rating: Sourced<Risk>; emm: Sourced<"planned" | "not_planned" | "not_stated">;
  labour: Sourced<"present" | "absent" | "not_applicable" | "not_stated">; ratedCriteria: Sourced<"yes" | "no">;
  contracts: ContractForm[];
};

export function blankContract(): ContractForm {
  return { title: "", category: "", estimatedCostUsd: "", riskRating: "", bankOversight: "", competition: "", selectionMethod: "", evaluationMethod: "",
    envelopes: "", ratedCriteriaWeightPercent: "", exemption: "", justification: "", lowValueLowRisk: false, sourceText: "" };
}

export function blankPpsdForm(): PpsdForm {
  const sourced = { value: "" as const, sourceText: "" };
  return { form: "short", documentDate: "", rating: { ...sourced }, emm: { ...sourced }, labour: { ...sourced }, ratedCriteria: { ...sourced }, contracts: [blankContract()] };
}

const sourcedLabels: Record<"rating" | "emm" | "labour" | "ratedCriteria", string> = {
  rating: "the procurement risk rating", emm: "Early Market Engagement", labour: "the local labour assessment", ratedCriteria: "Rated Criteria",
};

function number(label: string, text: string): number | undefined {
  if (!text.trim()) return undefined;
  const value = Number(text.replace(/[,_\s]/g, ""));
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} must be a number, for example 62000000.`);
  return value;
}

/** The request body for PUT /journey/projects/{id}/ppsd. A value you give must come with the words it came from; blank optional fields are left out. */
export function ppsdFormToBody(form: PpsdForm): object {
  const body: Record<string, unknown> = { form: form.form };
  if (form.documentDate) body.documentDate = form.documentDate;
  const sourced = (key: keyof typeof sourcedLabels, name: string, convert: (value: string) => unknown = (v) => v) => {
    const { value, sourceText } = form[key];
    if (!value) return;
    if (!sourceText.trim()) throw new Error(`Add the words from the PPSD that state ${sourcedLabels[key]}.`);
    body[name] = { value: convert(value), sourceText: sourceText.trim() };
  };
  sourced("rating", "overallRiskRating");
  sourced("emm", "earlyMarketEngagement");
  sourced("labour", "localLabourAssessment");
  sourced("ratedCriteria", "ratedCriteriaDescribed", (v) => v === "yes");
  const contracts = [];
  for (const [index, c] of form.contracts.entries()) {
    if (JSON.stringify(c) === JSON.stringify(blankContract())) continue;
    const row = `Contract ${index + 1}`;
    if (!c.title.trim()) throw new Error(`${row} needs a title.`);
    if (!c.sourceText.trim()) throw new Error(`Add the words from the PPSD for "${c.title}" (its row in the summary table).`);
    const cost = number(`${row} estimated cost`, c.estimatedCostUsd);
    const weight = number(`${row} Rated Criteria weighting`, c.ratedCriteriaWeightPercent);
    if (!c.category) throw new Error(`${row} needs a category.`);
    const out: Record<string, unknown> = { title: c.title.trim(), category: c.category, lowValueLowRisk: c.lowValueLowRisk, sourceText: c.sourceText.trim() };
    if (cost !== undefined) out.estimatedCostUsd = cost;
    if (weight !== undefined) out.ratedCriteriaWeightPercent = weight;
    for (const key of ["riskRating", "bankOversight", "competition", "envelopes", "exemption"] as const) if (c[key]) out[key] = c[key];
    for (const key of ["selectionMethod", "evaluationMethod", "justification"] as const) if (c[key].trim()) out[key] = c[key].trim();
    contracts.push(out);
  }
  body.contracts = contracts;
  return body;
}

type SavedValue = { value: string | boolean; sourceText: string };
export type PpsdRecord = {
  version?: number; form?: "short" | "long"; documentDate?: string; overallRiskRating?: SavedValue; earlyMarketEngagement?: SavedValue;
  localLabourAssessment?: SavedValue; ratedCriteriaDescribed?: SavedValue; contracts?: (Partial<Record<keyof ContractForm | "estimatedCostUsd" | "ratedCriteriaWeightPercent", unknown>> & { id: string })[];
  createdBy?: string | null; createdAt?: string;
};

/** The form for a saved record, so a new version starts from the last one. */
export function ppsdRecordToForm(record: object): PpsdForm {
  const r = record as PpsdRecord;
  const form = blankPpsdForm();
  const sourced = <T extends string>(saved?: SavedValue, convert: (value: string | boolean) => string = String): Sourced<T> =>
    saved ? { value: convert(saved.value) as T, sourceText: saved.sourceText } : { value: "", sourceText: "" };
  form.form = r.form ?? "short";
  form.documentDate = r.documentDate ?? "";
  form.rating = sourced(r.overallRiskRating);
  form.emm = sourced(r.earlyMarketEngagement);
  form.labour = sourced(r.localLabourAssessment);
  form.ratedCriteria = sourced(r.ratedCriteriaDescribed, (v) => (v ? "yes" : "no"));
  form.contracts = (r.contracts ?? []).map((c) => {
    const blank = blankContract();
    const out: Record<string, unknown> = { ...blank };
    for (const key of Object.keys(blank) as (keyof ContractForm)[]) {
      const v = c[key];
      if (v === undefined || v === null) continue;
      out[key] = typeof blank[key] === "boolean" ? Boolean(v) : String(v);
    }
    return out as ContractForm;
  });
  if (!form.contracts.length) form.contracts = [blankContract()];
  return form;
}

// ---- Step 3: benchmarks and links ----

export function benchmarkWarning(n: number): string | undefined {
  if (n <= 0) return "No benchmark: fewer than 10 comparable packages have this stage timed.";
  if (n < 10) return `Fewer than 10 comparable packages (${n}): treat this benchmark with care.`;
  return undefined;
}

const stop = new Set(["of", "the", "and", "for", "to", "in", "a", "an", "supply", "provision"]);
const words = (text: string) => new Set((text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !stop.has(w)));

/** The PPSD contract whose title shares the most words with the plan row's title (a suggestion the specialist confirms); none under 30% overlap. */
export function closestContract<T extends { id: string; title: string }>(title: string, contracts: T[]): T | undefined {
  const a = words(title);
  let best: T | undefined, bestScore = 0;
  for (const c of contracts) {
    const b = words(c.title);
    const union = new Set([...a, ...b]).size;
    const score = union ? [...a].filter((w) => b.has(w)).length / union : 0;
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return bestScore >= 0.3 ? best : undefined;
}

// ---- What every step panel receives ----

export type StepProps = {
  packageId: string; projectId: string; name?: string; method?: string; reviewType?: string;
  /** What the rule pack says this step does not check yet. */
  notChecked: string[];
  /** Call after something the rail shows (a step status, an open finding) changed. */
  onChanged: () => void;
};

// ---- Steps 4 to 6 ----

export const WEEKENDS: Record<string, { days: string; week: string }> = {
  "sat-sun": { days: "Saturday and Sunday", week: "Monday to Friday" },
  "fri-sat": { days: "Friday and Saturday", week: "Sunday to Thursday" },
  "thu-fri": { days: "Thursday and Friday", week: "Saturday to Wednesday" },
  fri: { days: "Friday only", week: "Saturday to Thursday" },
  sat: { days: "Saturday only", week: "Sunday to Friday" },
};

/** The Business Day assumption the award dates rest on, stated on the page. */
export function businessDayText(holidays: string[], weekend = ""): string {
  const week = WEEKENDS[weekend]?.week ?? "the working week of the borrower country";
  return holidays.length
    ? `Business Days: ${week}, without the ${holidays.length} public holiday${holidays.length === 1 ? "" : "s"} you entered.`
    : `Business Days: ${week}, with no public holidays entered. Add the Borrower's public holidays to correct the dates.`;
}

/** Entered figures that differ from the record, side by side; fields that agree (or that the record does not hold) are left out. */
export function conflictRows(entered: Record<string, unknown>, record: Record<string, unknown>): { field: string; entered: unknown; record: unknown }[] {
  return Object.keys(record).filter((field) => field in entered && entered[field] !== record[field]).map((field) => ({ field, entered: entered[field], record: record[field] }));
}

export type AwardTimeline = { standstillEnd: string | null; debriefRequestDeadline: string; debriefDue: string; contractAwardNoticeDue: string | null; lateDebriefDue?: string | null };

/** The deadlines that follow the Notification of Intention to Award, earliest first. */
export function awardRows(t: AwardTimeline): { label: string; date: string; rule: string }[] {
  const rows = [
    { label: "Last day to ask for a debrief", date: t.debriefRequestDeadline, rule: "Regulations 5.81: 3 Business Days" },
    { label: "Debrief due", date: t.debriefDue, rule: "Regulations 5.82: 5 Business Days after the request" },
    { label: "Standstill period ends", date: t.standstillEnd, rule: "Regulations 5.79: 10 Business Days; no award before or during it" },
    { label: "Debrief for a late request, due", date: t.lateDebriefDue ?? null, rule: "Regulations 5.84: normally within 15 Business Days of the Contract Award Notice" },
    { label: "Contract Award Notice due", date: t.contractAwardNoticeDue, rule: "Regulations 5.93: 10 Business Days after notifying the successful bidder" },
  ];
  return rows.filter((r): r is { label: string; date: string; rule: string } => !!r.date).sort((a, b) => a.date.localeCompare(b.date));
}

// ---- Steps 7 and 8 ----

/** What a signature says. It is a record that the specialist confirmed the content, never an approval or a clearance. */
export function signLabel(by: string, date: string): string {
  return `Signed by ${by} on ${date}. Record of confirmation, not an approval.`;
}

export function signButtonDisabled(blockers: string[]): boolean {
  return blockers.length > 0;
}

/** Signing needs nothing standing in the way and the specialist's own name. */
export function canSign(blockers: string[], name: string): boolean {
  return !signButtonDisabled(blockers) && name.trim().length > 0;
}

/** Actual against planned, with its sign; blank when there is no actual date. */
export function varianceText(days: number | null | undefined): string {
  if (days === null || days === undefined) return "";
  if (days === 0) return "on the planned date";
  return `${days > 0 ? "+" : "-"}${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"}`;
}

export type Source = { document?: string; edition?: string; paragraph?: string; recordId?: string; label?: string; url?: string };

/** Where a line of the brief comes from, in words. */
export function sourceText(source: Source): string {
  return source.label ?? source.recordId ?? [source.document, source.edition, source.paragraph].filter(Boolean).join(", ");
}

export type Milestone = { name: string; planned?: string; actual?: string; varianceDays?: number | null; plannedSource?: string; actualSource?: string };

/** The suggested milestones first, in their order; a date the specialist already has is never replaced, and milestones only they have stay at the end. */
export function startingMilestones(now: Milestone[], found: Milestone[]): Milestone[] {
  const same = (a: Milestone, b: Milestone) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
  const merged = found.map((f) => {
    const mine = now.find((m) => same(m, f));
    if (!mine) return f;
    const out: Milestone = { ...mine };
    if (!mine.planned && f.planned) { out.planned = f.planned; out.plannedSource = f.plannedSource; }
    if (!mine.actual && f.actual) { out.actual = f.actual; out.actualSource = f.actualSource; }
    return out;
  });
  return [...merged, ...now.filter((m) => !found.some((f) => same(m, f)))];
}

/** How a similar package recorded in PRISM turned out. */
export type OutcomeCase = {
  packageId: string; description?: string | null; country?: string | null; reasons: string[]; timing?: { text: string } | null;
  interventions: { date: string; what: string; result: string }[];
};

export type Brief = {
  packageId: string; version: number; status: "draft" | "signed";
  lines: { text: string; source: Source; ruleId: string | null }[];
  narrative: { text: string; sources: Source[] }[]; narrativeNote?: string | null; changedSince?: string | null;
  dataCutOff: { date: string; rulePackVersion: string };
  sourceCoverage: { ppsdVersion: number | null; stepsWithFindings: number[]; notChecked: Record<string, string[]> };
  blockers: string[]; signedBy: string | null; signedAccount?: string | null; signedAt: string | null; contentHash: string | null; signatureLabel?: string;
};

// ---- How findings, lessons and award figures read ----

/** The contract a finding is about; nothing for a finding about the whole project. */
export function findingSubject(finding: Finding): string | undefined {
  return typeof finding.values.title === "string" && finding.values.title ? finding.values.title : undefined;
}

export type LessonCitation = { id?: string; docId?: string; title?: string | null; section?: string | null; url?: string | null; projectId?: string | null; projectName?: string | null };

/** Where a lesson comes from, so it can be checked: the report, the section, the project, and a link when it is a World Bank document. */
export function lessonSource(citation: LessonCitation): { text: string; project?: string; url?: string } {
  const title = citation.title?.trim() || `Report ${citation.docId ?? citation.id ?? ""}`.trim();
  const project = citation.projectName ? `${citation.projectName}${citation.projectId ? ` (${citation.projectId})` : ""}` : citation.projectId || undefined;
  let url: string | undefined;
  if (citation.url && URL.canParse(citation.url)) {
    const parsed = new URL(citation.url);
    if (/^https?:$/.test(parsed.protocol) && ["documents.worldbank.org", "documents1.worldbank.org"].includes(parsed.hostname)) {
      parsed.protocol = "https:";
      url = parsed.href;
    }
  }
  return { text: [title, citation.section].filter(Boolean).join(", "), project, url };
}

export function fieldText(field: string, value: unknown): { label: string; value: string } {
  if (field === "recommendedAmountUsd") return { label: "Recommended amount", value: "US$" + Number(value).toLocaleString("en-US", { maximumFractionDigits: 0 }) };
  if (field === "recommendedAmount") return { label: "Recommended amount", value: String(value) };
  if (field === "awardDate") return { label: "Contract award date", value: String(value) };
  return { label: field, value: String(value) };
}

/** Dates typed in one box, separated by spaces, commas or semicolons. */
export function dateList(text: string): string[] {
  return text.split(/[\s,;]+/).filter(Boolean);
}

// ---- Step 3: the plan row, typed or read from the published plan ----

export type PlanForm = {
  title: string; method: string; reviewType: string; competition: string; estimatedCostUsd: string; periodFrom: string; periodTo: string; planDate: string;
  planVersion: string; sourceText: string; dates: Record<string, string>;
};

/** The plan row as the backend takes and returns it. */
export type PlanRow = Partial<Omit<PlanForm, "estimatedCostUsd" | "dates">> & { id?: string; estimatedCostUsd?: number; plannedDates?: Record<string, string> };

/** What was read from the project's latest published plan, with the column and the words behind each value. */
export type PublishedPlanRow = {
  planRow: PlanRow; words: { field: string; column: string; text: string }[]; missing: string[]; status: string | null; cancelled: boolean;
  plan: { title: string | null; date: string | null; url: string };
};

const planTextFields = ["title", "method", "reviewType", "competition", "periodFrom", "periodTo", "planDate", "planVersion", "sourceText"] as const;

export function blankPlanForm(): PlanForm {
  return { title: "", method: "", reviewType: "", competition: "", estimatedCostUsd: "", periodFrom: "", periodTo: "", planDate: "", planVersion: "", sourceText: "", dates: {} };
}

export function planRowToForm(row: PlanRow): PlanForm {
  const form = blankPlanForm();
  for (const key of planTextFields) form[key] = row[key] ?? "";
  form.estimatedCostUsd = row.estimatedCostUsd === undefined ? "" : String(row.estimatedCostUsd);
  form.dates = { ...row.plannedDates };
  return form;
}

/** Put the published plan's values in the form: only where it is blank, or over what is there when the specialist asks for it. A typed title always stays (plans cut
 * long ones short), and so does every value the plan does not give. */
export function fillFromPlan(form: PlanForm, row: PlanRow, replace: boolean): PlanForm {
  const plan = planRowToForm(row);
  const pick = (now: string, read: string) => (read && (replace || !now.trim()) ? read : now);
  const out = { ...form, estimatedCostUsd: pick(form.estimatedCostUsd, plan.estimatedCostUsd), dates: { ...form.dates } };
  for (const key of planTextFields) out[key] = key === "title" ? form.title || plan.title : pick(form[key], plan[key]);
  for (const [key, date] of Object.entries(plan.dates)) out.dates[key] = pick(form.dates[key] ?? "", date);
  return out;
}

/** The body for the plan checks; blank fields are left out. */
export function planFormToRow(id: string, form: PlanForm): PlanRow {
  const row: PlanRow = { id, plannedDates: Object.fromEntries(Object.entries(form.dates).filter(([, date]) => date)) };
  for (const key of planTextFields) if (form[key].trim()) row[key] = form[key].trim();
  const cost = number("The estimated cost", form.estimatedCostUsd);
  if (cost !== undefined) row.estimatedCostUsd = cost;
  return row;
}

// ---- Step 2: what was read from the PPSD document ----

export type Passage = { text: string; page?: number };

/** What a PPSD states, proposed for the specialist to confirm; `passages` are text to choose from where a judgement is needed. */
export type PpsdReading = {
  record: Omit<PpsdRecord, "contracts"> & { contracts?: object[] };
  passages: Partial<Record<"overallRiskRating" | "earlyMarketEngagement" | "localLabourAssessment" | "ratedCriteriaDescribed", Passage[]>>;
  missing: string[]; isPpsd: boolean; warnings?: string[];
  source: { kind: "file" | "published"; title: string | null; date: string | null; url: string | null };
};

/** Put what was read in the form: only where it is blank, or over what is there when the specialist asks for it. What the document does not give stays as it is. */
export function fillPpsd(form: PpsdForm, reading: PpsdReading, replace: boolean): PpsdForm {
  const read = ppsdRecordToForm(reading.record);
  const empty = JSON.stringify(blankContract());
  const untouched = JSON.stringify(form) === JSON.stringify(blankPpsdForm());
  return {
    ...form,
    form: reading.record.form && (replace || untouched) ? read.form : form.form,
    documentDate: read.documentDate && (replace || !form.documentDate) ? read.documentDate : form.documentDate,
    rating: read.rating.value && (replace || !form.rating.value) ? read.rating : form.rating,
    contracts: reading.record.contracts?.length && (replace || form.contracts.every((c) => JSON.stringify(c) === empty)) ? read.contracts : form.contracts,
  };
}

type Deadlines = { notice?: string | null; dataSheet?: string | null };
type Blank = { text: string; page?: number };
/** Step 4 as it is sent and saved: only what is known. */
export type BiddingEntry = {
  competition?: string; noticeDate?: string; submissionDate?: string; method?: string; planMethod?: string; ratedCriteria?: boolean; ratedCriteriaWeightPercent?: number;
  envelopes?: string; reference?: string; agreedShorterWithBank?: boolean; holidays?: string[]; weekend?: string; deadlines?: Deadlines; blanks?: Blank[]; clauses?: ClauseSummary;
};
export type BiddingReading = {
  entry: BiddingEntry; words: { field: string; text: string; page?: number }[]; deadlines: Deadlines; blanks: Blank[]; missing: string[]; isBiddingDocument: boolean; warnings?: string[];
  source: { kind: "file"; title: string }; clauses: ClauseComparison;
};
export type BiddingForm = {
  competition: string; noticeDate: string; submissionDate: string; method: string; planMethod: string; ratedCriteria: "" | "yes" | "no"; ratedCriteriaWeightPercent: string;
  envelopes: string; reference: string; agreedShorterWithBank: boolean; holidays: string; weekend: string; deadlines?: Deadlines; blanks?: Blank[]; clauses?: ClauseSummary;
};
const BIDDING_TEXT = ["competition", "noticeDate", "submissionDate", "method", "planMethod", "envelopes", "reference"] as const;

/** Nothing about the document is assumed; only the plan's method is known beforehand. */
export function blankBiddingForm(planMethod: string): BiddingForm {
  return { competition: "", noticeDate: "", submissionDate: "", method: "", planMethod, ratedCriteria: "", ratedCriteriaWeightPercent: "", envelopes: "", reference: "", agreedShorterWithBank: false, holidays: "", weekend: "" };
}

/** The entry's values over the form's; what the entry does not hold stays as it is. */
export function biddingEntryToForm(form: BiddingForm, entry: BiddingEntry): BiddingForm {
  const next = { ...form };
  for (const field of BIDDING_TEXT) if (entry[field]) next[field] = entry[field];
  if (entry.ratedCriteria !== undefined) next.ratedCriteria = entry.ratedCriteria ? "yes" : "no";
  if (entry.ratedCriteriaWeightPercent !== undefined) next.ratedCriteriaWeightPercent = String(entry.ratedCriteriaWeightPercent);
  if (entry.agreedShorterWithBank !== undefined) next.agreedShorterWithBank = entry.agreedShorterWithBank;
  if (entry.holidays) next.holidays = entry.holidays.join(", ");
  if (entry.weekend) next.weekend = entry.weekend;
  if (entry.deadlines) next.deadlines = entry.deadlines;
  if (entry.blanks) next.blanks = entry.blanks;
  if (entry.clauses) next.clauses = entry.clauses;
  return next;
}

/** Put what the document states in the form, with its two deadlines, the blanks left in it and how its fixed clauses compare. */
export function fillBidding(form: BiddingForm, reading: BiddingReading): BiddingForm {
  const deadlines = Object.fromEntries(Object.entries(reading.deadlines).filter(([, day]) => day));
  return { ...biddingEntryToForm(form, reading.entry), deadlines, blanks: reading.blanks, clauses: reading.clauses.summary };
}

export function biddingFormToBody(form: BiddingForm): BiddingEntry {
  const body: BiddingEntry = {};
  for (const field of BIDDING_TEXT) if (form[field].trim()) body[field] = form[field].trim();
  if (form.ratedCriteria) body.ratedCriteria = form.ratedCriteria === "yes";
  if (form.ratedCriteria === "yes" && form.ratedCriteriaWeightPercent.trim()) {
    const weight = Number(form.ratedCriteriaWeightPercent.replace("%", ""));
    if (!(weight >= 0 && weight <= 100)) throw new Error("The Rated Criteria weighting must be a number from 0 to 100.");
    body.ratedCriteriaWeightPercent = weight;
  }
  if (form.deadlines) body.deadlines = form.deadlines;
  if (form.blanks) body.blanks = form.blanks;
  if (form.clauses) body.clauses = form.clauses;
  if (form.weekend) body.weekend = form.weekend;
  return { ...body, agreedShorterWithBank: form.agreedShorterWithBank, holidays: dateList(form.holidays) };
}

// ---- Step 5: the facts of the evaluation report. No field names a bidder. ----

const EVALUATION_TEXT = ["evaluationReportDate", "noaDate", "awardDate", "submissionDate", "openingDate", "technicalResultsDate", "financialOpeningDate", "bidValidUntil", "method", "reference"] as const;

export type EvaluationFacts = Partial<Record<(typeof EVALUATION_TEXT)[number], string>> & {
  bidsReceived?: number; recommendedAmount?: number; recommendedCurrency?: string; recommendedAmountUsd?: number; holidays?: string[]; weekend?: string;
};
export type EvaluationReading = {
  entry: EvaluationFacts; words: { field: string; text: string; page?: number }[]; missing: string[]; isEvaluationReport: boolean; warnings?: string[]; source: { kind: "file"; title: string };
};
export type EvaluationForm = Record<(typeof EVALUATION_TEXT)[number] | "bidsReceived" | "recommendedAmount" | "recommendedCurrency" | "holidays" | "weekend", string>;

export function blankEvaluationForm(): EvaluationForm {
  return { bidsReceived: "", evaluationReportDate: "", noaDate: "", awardDate: "", submissionDate: "", openingDate: "", technicalResultsDate: "", financialOpeningDate: "", bidValidUntil: "",
    method: "", reference: "", recommendedAmount: "", recommendedCurrency: "", holidays: "", weekend: "" };
}

/** The facts over the form's values; what the facts do not hold stays as it is. The amount and its currency always go together. */
export function evaluationFactsToForm(form: EvaluationForm, facts: EvaluationFacts): EvaluationForm {
  const next = { ...form };
  for (const field of EVALUATION_TEXT) { const value = facts[field]; if (value) next[field] = value; }
  if (facts.bidsReceived != null) next.bidsReceived = String(facts.bidsReceived);
  if (facts.recommendedAmount != null) { next.recommendedAmount = String(facts.recommendedAmount); next.recommendedCurrency = facts.recommendedCurrency ?? ""; }
  else if (facts.recommendedAmountUsd != null) { next.recommendedAmount = String(facts.recommendedAmountUsd); next.recommendedCurrency = "USD"; }
  if (facts.holidays?.length) next.holidays = facts.holidays.join(", ");
  if (facts.weekend) next.weekend = facts.weekend;
  return next;
}

/** Put what the report states in the form. */
export const fillEvaluation = evaluationFactsToForm;

export function evaluationFormToBody(form: EvaluationForm): EvaluationFacts {
  const body: EvaluationFacts = {};
  for (const field of EVALUATION_TEXT) if (form[field].trim()) body[field] = form[field].trim();
  if (form.bidsReceived.trim()) {
    if (!/^\d+$/.test(form.bidsReceived.trim())) throw new Error("Bids received must be a whole number.");
    body.bidsReceived = Number(form.bidsReceived);
  }
  if (form.recommendedAmount.trim()) {
    const amount = Number(form.recommendedAmount.replace(/[,_\s]/g, "")), currency = form.recommendedCurrency.trim().toUpperCase();
    if (!(amount >= 0 && Number.isFinite(amount))) throw new Error("The recommended amount must be a number.");
    if (!currency) throw new Error("Give the currency of the recommended amount.");
    if (!/^[A-Z]{3}$/.test(currency)) throw new Error("Write the currency in three letters, such as USD or KES.");
    body.recommendedAmount = amount;
    body.recommendedCurrency = currency;
    if (currency === "USD") body.recommendedAmountUsd = amount;
  }
  if (form.weekend) body.weekend = form.weekend;
  return { ...body, holidays: dateList(form.holidays) };
}

// ---- Which rules apply here? ----

export type LookupRule = {
  id: string; steps: number[]; title: string; says: string; when: string; applies: "yes" | "no" | "depends"; checks: string[]; words: string;
  source: { document: string; edition: string; effective: string; paragraph: string; page: number; url: string | null };
};
const SMALL_WORDS = new Set(("a about an and any apply applies are as at be before by can do does for from get gets happen happens has have how i if in is it its long many much must need needs of on or "
  + "rule rules should that the there this to under what when where which who why will with").split(" "));

/** The words of a question that say something; the plural "s" is dropped so "complaints" finds "complaint". */
function searchWords(text: string): string[] {
  const words = text.toLowerCase().match(/\d+(?:\.\d+)+|[\p{L}\d]+/gu) ?? [];
  return words.filter((w) => !SMALL_WORDS.has(w)).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
}

/** Every paragraph a citation covers: "5.78 to 5.80" is 5.78, 5.79 and 5.80. */
function paragraphs(citation: string): string {
  return citation.replace(/(\d+)\.(\d+) to (\d+)\.(\d+)/g, (all, a, from, b, to) => a !== b ? all : Array.from({ length: Number(to) - Number(from) + 1 }, (_, i) => `${a}.${Number(from) + i}`).join(" "));
}

/** The rules of the step; or, once something is typed, the rules of any step that hold the most of its words, those with the words in the title first. */
export function findRules(rules: LookupRule[], step: number, question: string): LookupRule[] {
  if (!question.trim()) return rules.filter((r) => r.steps.includes(step));
  const asked = searchWords(question);
  const starts = (text: string, word: string) => searchWords(text).some((w) => w.startsWith(word));
  const scored = rules.map((r, at) => {
    const cited = searchWords(paragraphs(r.source.paragraph));
    const found = asked.filter((w) => cited.includes(w) || starts(`${r.title} ${r.says} ${r.when} ${r.words}`, w));
    return { r, at, found: found.length, titled: found.filter((w) => starts(r.title, w)).length };
  });
  const most = Math.max(0, ...scored.map((s) => s.found));
  return scored.filter((s) => s.found && s.found === most).sort((a, b) => b.titled - a.titled || a.at - b.at).map((s) => s.r);
}

export function groupRules(rules: LookupRule[]): { applies: LookupRule["applies"]; rules: LookupRule[] }[] {
  return (["yes", "depends", "no"] as const).map((applies) => ({ applies, rules: rules.filter((r) => r.applies === applies) })).filter((g) => g.rules.length);
}

// ---- The bidding document's fixed clauses beside the Bank's standard document ----

/** A piece of a clause: in both documents, or only in the one it is shown for. */
export type ClausePiece = ["both" | "only", string];
export type StandardDocument = { title: string; edition: string; url: string };
export type ClauseDifference = { part: string; clause: string; heading: string; kind: "changed" | "missing" | "added"; page?: number | null; standard: ClausePiece[]; document: ClausePiece[] };
export type ClauseSummary = { standard: string | null; edition: string | null; laterEditions: string[]; clauses: string[]; count: number; partsNotFound: string[] };
export type ClauseComparison = {
  standard: (StandardDocument & { id: string }) | null; later: StandardDocument[]; parts: { part: string; name: string; found: boolean; clauses: number; same: number }[];
  differences: ClauseDifference[]; summary: ClauseSummary;
};

/** "2025-03" as "March 2025". */
export function monthYear(edition: string): string {
  return new Date(`${edition}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** The pieces with each long stretch that is the same in both cut to the words next to a change. */
export function shorten(pieces: ClausePiece[], keep = 25): ClausePiece[] {
  return pieces.map(([mark, text], at) => {
    const words = text.trim().split(/\s+/);
    const first = at === 0, last = at === pieces.length - 1;
    if (mark === "only" || words.length <= keep * (first || last ? 1 : 2) + 5) return [mark, text];
    const head = first ? "" : `${words.slice(0, keep).join(" ")} `, tail = last ? "" : ` ${words.slice(-keep).join(" ")} `;
    return [mark, `${head}…${tail}`];
  });
}
