import assert from "node:assert/strict";
import { test } from "node:test";
import { fillPpsd, blankPlanForm, fillFromPlan, planFormToRow, planRowToForm, fieldText, findingSubject, lessonSource, awardRows, canSign, signButtonDisabled, signLabel, varianceText, benchmarkWarning, blankPpsdForm, businessDayText, conflictRows, closestContract, openFindingCount, ppsdFormToBody, ppsdRecordToForm, railSteps, readJourneyState, type Finding, biddingEntryToForm, biddingFormToBody, blankBiddingForm, fillBidding, blankEvaluationForm, evaluationFactsToForm, evaluationFormToBody, fillEvaluation, findRules, groupRules, monthYear, shorten, sourceText, startingMilestones, type BiddingReading, type LookupRule } from "./journey-data";

const titles = ["Support the PPSD", "Review the PPSD", "Clear the Procurement Plan", "Prior review of bidding documents", "Review the evaluation report",
  "Award, standstill and complaints", "Sign the planning brief", "Learn from the outcome"];

function state(over: Record<number, object> = {}) {
  return {
    packageId: "P181295/SB-1", projectId: "P181295",
    steps: titles.map((title, i) => ({ step: i + 1, title, status: "not_started", applicability: "applies", reason: "", openFindings: 0,
      changedBy: null, changedAt: null, ...over[i + 1] })),
  };
}

function finding(result: Finding["result"], decision?: Finding["decision"]): Finding {
  return { id: "x", ruleId: "R-01", result, message: "m", source: { document: "d", edition: "e", paragraph: "p" }, decision: decision ?? null, values: {}, action: "", subject: "" };
}

test("railSteps returns eight steps in journey order", () => {
  const steps = railSteps(readJourneyState(state()));
  assert.deepEqual(steps.map((s) => s.step), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(steps.map((s) => s.title), titles);
  assert.ok(steps.every((s) => s.status === "not_started"));
});

test("railSteps marks post-review steps 4 and 5 as sampled with the reason", () => {
  const steps = railSteps(readJourneyState(state({ 4: { applicability: "sampled", reason: "Bank reviews a sample after award" }, 5: { applicability: "sampled", reason: "Bank reviews a sample after award" } })));
  assert.equal(steps[3].status, "sampled");
  assert.equal(steps[3].reason, "Bank reviews a sample after award");
  assert.equal(steps[4].status, "sampled");
  assert.equal(steps[2].status, "not_started");
});

test("railSteps shows not applicable ahead of progress already recorded", () => {
  const steps = railSteps(readJourneyState(state({ 4: { applicability: "not_applicable", status: "done", reason: "no review for quotations" } })));
  assert.equal(steps[3].status, "not_applicable");
});

test("readJourneyState rejects a state with an unknown status", () => {
  assert.throws(() => readJourneyState(state({ 3: { status: "finished" } })));
  assert.throws(() => readJourneyState({ packageId: "x" }));
});

test("openFindingCount counts only undecided flag and not_checkable findings", () => {
  const list = [finding("flag"), finding("not_checkable"), finding("pass"), finding("flag", "accept"), finding("not_checkable", "reject")];
  assert.equal(openFindingCount(list), 2);
});

test("ppsdFormToBody rejects a value with empty source words", () => {
  const form = blankPpsdForm();
  form.rating = { value: "substantial", sourceText: "  " };
  assert.throws(() => ppsdFormToBody(form), /words from the PPSD/);
});

test("ppsdFormToBody maps contracts and omits blank optional fields", () => {
  const form = blankPpsdForm();
  form.form = "long";
  form.rating = { value: "substantial", sourceText: "rated substantial" };
  form.contracts = [{ ...blankPpsdForm().contracts[0], title: "Works A", category: "works", estimatedCostUsd: "62000000", competition: "international", sourceText: "Works A 62,000,000" }];
  const body = ppsdFormToBody(form) as Record<string, unknown>;
  assert.deepEqual(body.overallRiskRating, { value: "substantial", sourceText: "rated substantial" });
  assert.ok(!("earlyMarketEngagement" in body) && !("documentDate" in body));
  assert.deepEqual(body.contracts, [{ title: "Works A", category: "works", estimatedCostUsd: 62000000, competition: "international", lowValueLowRisk: false, sourceText: "Works A 62,000,000" }]);
});

test("ppsdFormToBody rejects a contract with no title or no source words and a cost that is not a number", () => {
  const form = blankPpsdForm();
  form.contracts = [{ ...form.contracts[0], title: "", sourceText: "x" }];
  assert.throws(() => ppsdFormToBody(form), /title/);
  form.contracts = [{ ...form.contracts[0], title: "A", sourceText: "" }];
  assert.throws(() => ppsdFormToBody(form), /words from the PPSD/);
  form.contracts = [{ ...form.contracts[0], title: "A", sourceText: "x", estimatedCostUsd: "lots" }];
  assert.throws(() => ppsdFormToBody(form), /number/);
});

test("ppsdRecordToForm turns a saved record back into the form it came from", () => {
  const form = blankPpsdForm();
  form.form = "long";
  form.documentDate = "2026-09-01";
  form.emm = { value: "planned", sourceText: "EME planned" };
  form.contracts = [{ ...form.contracts[0], title: "Works A", category: "works", estimatedCostUsd: "62000000", riskRating: "high", sourceText: "row" }];
  const back = ppsdRecordToForm({ ...(ppsdFormToBody(form) as object), version: 3, contracts: (ppsdFormToBody(form) as { contracts: object[] }).contracts.map((c, i) => ({ ...c, id: `P1:3:${i + 1}`, rowNo: i + 1 })) });
  assert.deepEqual(back, form);
});

test("benchmarkWarning returns the under-10 text for n 9 and none for n 10", () => {
  assert.match(benchmarkWarning(9) ?? "", /fewer than 10 comparable packages/i);
  assert.equal(benchmarkWarning(10), undefined);
  assert.match(benchmarkWarning(0) ?? "", /no benchmark/i);
});

test("closestContract suggests the contract with the most title words in common and none when nothing overlaps", () => {
  const contracts = [{ id: "a", title: "Rehabilitation of rural roads" }, { id: "b", title: "Supply of laptops" }];
  assert.equal(closestContract("Laptops supply for schools", contracts)?.id, "b");
  assert.equal(closestContract("Consulting for audits", contracts), undefined);
});

test("businessDayText says which working week is counted: the borrower country's unless one is chosen", () => {
  assert.match(businessDayText([]), /borrower country/);
  assert.match(businessDayText([], "fri-sat"), /Sunday to Thursday/);
  assert.match(businessDayText([], "sat-sun"), /Monday to Friday/);
  assert.equal(biddingFormToBody(blankBiddingForm("RFB")).weekend, undefined);
  assert.equal(biddingFormToBody({ ...blankBiddingForm("RFB"), weekend: "fri-sat" }).weekend, "fri-sat");
  assert.equal(evaluationFormToBody({ ...blankEvaluationForm(), weekend: "thu-fri" }).weekend, "thu-fri");
  assert.equal(evaluationFactsToForm(blankEvaluationForm(), { weekend: "fri-sat" }).weekend, "fri-sat");
  assert.equal(biddingEntryToForm(blankBiddingForm("RFB"), { weekend: "fri-sat" }).weekend, "fri-sat");
  assert.match(businessDayText([]), /no public holidays/);
  assert.match(businessDayText(["2026-12-25", "2027-01-01"]), /2 public holidays/);
  assert.match(businessDayText(["2026-12-25"]), /1 public holiday\b/);
});

test("conflictRows pairs entered and record values and omits matching fields", () => {
  const rows = conflictRows({ recommendedAmountUsd: 1_000_000, awardDate: "2027-07-01", bidsReceived: 3 }, { recommendedAmountUsd: 1_200_000, awardDate: "2027-07-01" });
  assert.deepEqual(rows, [{ field: "recommendedAmountUsd", entered: 1_000_000, record: 1_200_000 }]);
  assert.deepEqual(conflictRows({}, { awardDate: "2027-07-01" }), []);
});

test("awardRows orders the deadlines by date and leaves out the ones that do not apply", () => {
  const rows = awardRows({ standstillEnd: "2027-01-01", debriefRequestDeadline: "2026-12-23", debriefDue: "2026-12-30", contractAwardNoticeDue: null });
  assert.deepEqual(rows.map((r) => r.date), ["2026-12-23", "2026-12-30", "2027-01-01"]);
  assert.equal(rows[0].label, "Last day to ask for a debrief");
  assert.deepEqual(awardRows({ standstillEnd: null, debriefRequestDeadline: "2026-12-23", debriefDue: "2026-12-30", contractAwardNoticeDue: null }).map((r) => r.date), ["2026-12-23", "2026-12-30"]);
});

test("signLabel never says approved or cleared and always says it is a record of confirmation", () => {
  const label = signLabel("Ana", "2026-12-21");
  assert.equal(label, "Signed by Ana on 2026-12-21. Record of confirmation, not an approval.");
  assert.doesNotMatch(label, /\b(approved|cleared|clearance)\b/i);
});

test("varianceText formats +3 and -2 with signs and is blank when the actual date is missing", () => {
  assert.equal(varianceText(3), "+3 days");
  assert.equal(varianceText(-2), "-2 days");
  assert.equal(varianceText(0), "on the planned date");
  assert.equal(varianceText(1), "+1 day");
  assert.equal(varianceText(null), "");
  assert.equal(varianceText(undefined), "");
});

test("signButtonDisabled is true while blockers exist", () => {
  assert.equal(signButtonDisabled(["1 finding is undecided"]), true);
  assert.equal(signButtonDisabled([]), false);
});

test("awardRows adds the debrief for a late request when its date is known", () => {
  const rows = awardRows({ standstillEnd: "2027-01-18", debriefRequestDeadline: "2027-01-07", debriefDue: "2027-01-14", contractAwardNoticeDue: null, lateDebriefDue: "2027-02-15" });
  assert.equal(rows.at(-1)?.label, "Debrief for a late request, due");
  assert.match(rows.at(-1)?.rule ?? "", /5\.84/);
});

test("canSign needs a name and no blockers", () => {
  assert.equal(canSign([], "Ana Lopez"), true);
  assert.equal(canSign([], "   "), false);
  assert.equal(canSign(["1 finding is undecided"], "Ana Lopez"), false);
});

test("lessonSource names the report, the section and the project, and only links to a World Bank page", () => {
  const citation = { docId: "34209366", title: " Restructuring Paper - P164824 ", section: "I. Status ¶5", url: "http://documents.worldbank.org/x.pdf", projectId: "P164824", projectName: "Enabling Digital Governance Project" };
  assert.deepEqual(lessonSource(citation), { text: "Restructuring Paper - P164824, I. Status ¶5", project: "Enabling Digital Governance Project (P164824)", url: "https://documents.worldbank.org/x.pdf" });
  assert.equal(lessonSource({ ...citation, url: "javascript:alert(1)" }).url, undefined);
  assert.equal(lessonSource({ ...citation, url: "https://evil.example/x.pdf" }).url, undefined);
  assert.equal(lessonSource({ docId: "9" }).text, "Report 9");
});

test("findingSubject says which contract a finding is about, and nothing for a project-wide one", () => {
  assert.equal(findingSubject({ ...finding("flag"), values: { title: "Harbour road" } }), "Harbour road");
  assert.equal(findingSubject(finding("flag")), undefined);
});

test("fieldText shows award figures the way a person writes them", () => {
  assert.deepEqual(fieldText("recommendedAmountUsd", 3216900), { label: "Recommended amount", value: "US$3,216,900" });
  assert.deepEqual(fieldText("awardDate", "2025-11-13"), { label: "Contract award date", value: "2025-11-13" });
});

const published = { id: "G-1", title: "Data system", method: "RFB", reviewType: "prior", competition: "international", estimatedCostUsd: 3000000,
  plannedDates: { notice: "2025-06-06", evaluationReport: "2025-09-30" }, planDate: "2026-02-23", planVersion: "update", sourceText: "Review Type: Prior" };

test("fillFromPlan fills only the blanks, so nothing typed is lost", () => {
  const typed = { ...blankPlanForm(), title: "My title", method: "Request for bids", estimatedCostUsd: "5", dates: { notice: "2025-07-20" } };
  const filled = fillFromPlan(typed, published, false);
  assert.equal(filled.title, "My title");
  assert.equal(filled.method, "Request for bids");
  assert.equal(filled.estimatedCostUsd, "5");
  assert.equal(filled.reviewType, "prior");
  assert.deepEqual(filled.dates, { notice: "2025-07-20", evaluationReport: "2025-09-30" });
  assert.equal(filled.planVersion, "update");
});

test("fillFromPlan replaces the values the plan gives when asked, and leaves the rest", () => {
  const typed = { ...blankPlanForm(), title: "My title", estimatedCostUsd: "5", periodFrom: "2025-01-01", dates: { notice: "2025-07-20", award: "2025-11-13" } };
  const filled = fillFromPlan(typed, published, true);
  assert.equal(filled.estimatedCostUsd, "3000000");
  assert.equal(filled.periodFrom, "2025-01-01");
  assert.deepEqual(filled.dates, { notice: "2025-06-06", award: "2025-11-13", evaluationReport: "2025-09-30" });
  assert.equal(filled.title, "My title");   // a plan cuts long titles short; the package's own name stays
});

test("a plan form survives being sent and loaded again", () => {
  const form = fillFromPlan(blankPlanForm(), published, false);
  const row = planFormToRow("G-1", form);
  assert.equal(row.estimatedCostUsd, 3000000);
  assert.ok(!("periodFrom" in row));
  assert.deepEqual(planRowToForm(row), form);
  assert.throws(() => planFormToRow("G-1", { ...form, estimatedCostUsd: "lots" }), /number/);
});

const reading = {
  record: {
    form: "long" as const, documentDate: "2025-06-23", overallRiskRating: { value: "substantial", sourceText: "Overall Procurement Risk Rating: Substantial", page: 12 },
    contracts: [{ title: "Office Equipment", category: "goods", estimatedCostUsd: 30000, bankOversight: "post", competition: "limited", selectionMethod: "RFQ", sourceText: "Office Equipment | $30,000", page: 30 },
      { title: "Project Manager", category: null, sourceText: "Project Manager | $1", page: 30 }],
  },
  passages: { earlyMarketEngagement: [{ text: "Market engagement was limited.", page: 4 }] }, missing: ["No date"], isPpsd: true,
  source: { kind: "published" as const, title: "Plan", date: "2026-11-02", url: "https://documents.worldbank.org/x.pdf" },
};

test("fillPpsd puts what was read in a blank form, each value with its words", () => {
  const form = fillPpsd(blankPpsdForm(), reading, false);
  assert.equal(form.form, "long");
  assert.equal(form.documentDate, "2025-06-23");
  assert.deepEqual(form.rating, { value: "substantial", sourceText: "Overall Procurement Risk Rating: Substantial" });
  assert.equal(form.contracts.length, 2);
  assert.equal(form.contracts[0].estimatedCostUsd, "30000");
  assert.equal(form.contracts[1].category, "");      // not guessed: saving asks for it
  assert.deepEqual(form.emm, { value: "", sourceText: "" });      // a passage is never a value
  assert.throws(() => ppsdFormToBody(form), /Contract 2 needs a category/);
});

test("fillPpsd keeps what was typed unless asked to replace it", () => {
  const typed = blankPpsdForm();
  typed.rating = { value: "high", sourceText: "my words" };
  typed.contracts = [{ ...typed.contracts[0], title: "Mine", category: "works", sourceText: "x" }];
  const kept = fillPpsd(typed, reading, false);
  assert.equal(kept.rating.value, "high");
  assert.deepEqual(kept.contracts.map((c) => c.title), ["Mine"]);
  assert.equal(kept.form, "short");
  assert.equal(kept.documentDate, "2025-06-23");
  const replaced = fillPpsd(typed, reading, true);
  assert.equal(replaced.rating.value, "substantial");
  assert.deepEqual(replaced.contracts.map((c) => c.title), ["Office Equipment", "Project Manager"]);
  const nothing = fillPpsd(typed, { ...reading, record: {} }, true);
  assert.deepEqual(nothing, typed);      // a document that gives nothing takes nothing away
});

const bidding = {
  entry: { method: "RFB", competition: "national", envelopes: "single", noticeDate: "2025-01-07", submissionDate: "2025-02-19", reference: "KE-1" },
  words: [{ field: "competition", text: "Bidding will be conducted through national competitive procurement", page: 4 }], deadlines: { notice: "2025-02-19", dataSheet: null },
  blanks: [{ text: "[insert rate]", page: 47 }], missing: [], isBiddingDocument: true, clauses: { standard: null, later: [], parts: [], differences: [], summary: { standard: null, edition: null, laterEditions: [], clauses: [], count: 0, partsNotFound: [] } }, source: { kind: "file" as const, title: "bid.pdf" },
};

test("a blank bidding form states nothing about the document", () => {
  assert.deepEqual(biddingFormToBody(blankBiddingForm("RFB")), { planMethod: "RFB", agreedShorterWithBank: false, holidays: [] });
});

test("fillBidding puts what the document states in the form and leaves the rest", () => {
  const form = fillBidding({ ...blankBiddingForm("RFQ"), competition: "international", holidays: "2025-01-20" }, bidding);
  assert.equal(form.competition, "national");
  assert.equal(form.planMethod, "RFQ");
  assert.equal(form.ratedCriteria, "");      // not read, so not claimed either way
  assert.equal(form.holidays, "2025-01-20");
  const body = biddingFormToBody(form);
  assert.deepEqual(body.blanks, bidding.blanks);
  assert.deepEqual(body.deadlines, { notice: "2025-02-19" });
  assert.ok(!("ratedCriteria" in body));
});

test("a bidding form survives being sent and loaded again", () => {
  const form = { ...fillBidding(blankBiddingForm("RFB"), bidding), ratedCriteria: "yes" as const, ratedCriteriaWeightPercent: "40", holidays: "2025-01-20" };
  assert.deepEqual(biddingEntryToForm(blankBiddingForm(""), biddingFormToBody(form)), form);
  assert.equal(biddingFormToBody({ ...form, ratedCriteria: "no" }).ratedCriteria, false);
  assert.ok(!("ratedCriteriaWeightPercent" in biddingFormToBody({ ...form, ratedCriteria: "no" })));
  assert.throws(() => biddingFormToBody({ ...form, ratedCriteriaWeightPercent: "lots" }), /number/);
});

const evaluationFacts = { bidsReceived: 5, evaluationReportDate: "2025-04-14", submissionDate: "2025-02-19", openingDate: "2025-02-19", method: "RFB", reference: "KE-1", recommendedAmount: 45300000.5, recommendedCurrency: "KES" };

test("a blank evaluation form sends no facts", () => {
  assert.deepEqual(evaluationFormToBody(blankEvaluationForm()), { holidays: [] });
});

test("fillEvaluation puts what the report states in the form and keeps what it does not", () => {
  const form = fillEvaluation({ ...blankEvaluationForm(), awardDate: "2025-06-01", bidsReceived: "3" }, evaluationFacts);
  assert.equal(form.bidsReceived, "5");
  assert.equal(form.awardDate, "2025-06-01");
  assert.equal(form.recommendedAmount, "45300000.5");
  assert.equal(form.recommendedCurrency, "KES");
});

test("evaluation facts survive saving and loading", () => {
  const form = { ...fillEvaluation(blankEvaluationForm(), evaluationFacts), technicalResultsDate: "2025-03-01", holidays: "2025-01-20" };
  assert.deepEqual(evaluationFactsToForm(blankEvaluationForm(), evaluationFormToBody(form)), form);
});

test("an amount in US dollars is also sent as the US$ amount, and one saved before currencies existed is still shown", () => {
  const body = evaluationFormToBody({ ...blankEvaluationForm(), recommendedAmount: "1,200,000", recommendedCurrency: "usd" });
  assert.deepEqual(body, { recommendedAmount: 1200000, recommendedCurrency: "USD", recommendedAmountUsd: 1200000, holidays: [] });
  const old = evaluationFactsToForm(blankEvaluationForm(), { recommendedAmountUsd: 900 });
  assert.deepEqual([old.recommendedAmount, old.recommendedCurrency], ["900", "USD"]);
});

test("the evaluation form refuses what it cannot send", () => {
  assert.throws(() => evaluationFormToBody({ ...blankEvaluationForm(), recommendedAmount: "5000" }), /currency/);
  assert.throws(() => evaluationFormToBody({ ...blankEvaluationForm(), recommendedAmount: "5000", recommendedCurrency: "shillings" }), /three letters/);
  assert.throws(() => evaluationFormToBody({ ...blankEvaluationForm(), recommendedAmount: "about 5", recommendedCurrency: "KES" }), /number/);
  assert.throws(() => evaluationFormToBody({ ...blankEvaluationForm(), bidsReceived: "2.5" }), /whole number/);
});

test("fieldText shows an amount in its own currency as it comes", () => {
  assert.deepEqual(fieldText("recommendedAmount", "KES 45,300,000"), { label: "Recommended amount", value: "KES 45,300,000" });
});

const at = (paragraph: string) => ({ document: "Procurement Regulations", edition: "Seventh Edition", effective: "2025-09", paragraph, page: 51, url: null });
const rule = (id: string, over: Partial<LookupRule> = {}): LookupRule => ({ id, steps: [6], title: "Standstill period", says: "No award until 10 Business Days have passed.", when: "Every contract", applies: "yes",
  checks: [], words: "wait", source: { document: "Procurement Regulations", edition: "Seventh Edition", effective: "2025-09", paragraph: "5.78 to 5.80", page: 51, url: "https://x.worldbank.org/a.pdf#page=51" }, ...over });
const lookup = [rule("standstill"), rule("late-bids", { steps: [5], title: "Late bids", says: "A bid received after the deadline is not considered.", words: "late", applies: "no", source: at("5.49") }),
  rule("complaint-award", { title: "Complaints about the award", says: "Made within the standstill period.", words: "complain protest", applies: "depends", source: at("Annex III, 3.1(c)") })];

test("with nothing typed, findRules gives the rules of the step", () => {
  assert.deepEqual(findRules(lookup, 6, "  ").map((r) => r.id), ["standstill", "complaint-award"]);
  assert.deepEqual(findRules(lookup, 7, ""), []);
});

test("a question searches every step, best match first, and small words do not count", () => {
  assert.deepEqual(findRules(lookup, 6, "What happens to a late bid?").map((r) => r.id), ["late-bids"]);
  assert.deepEqual(findRules(lookup, 1, "how long is the standstill").map((r) => r.id), ["standstill", "complaint-award"]);
  assert.deepEqual(findRules(lookup, 1, "complaints").map((r) => r.id), ["complaint-award"]);
  assert.deepEqual(findRules(lookup, 1, "5.79").map((r) => r.id), ["standstill"]);   // inside 5.78 to 5.80
  assert.deepEqual(findRules(lookup, 1, "5.78").map((r) => r.id), ["standstill"]);
  assert.deepEqual(findRules(lookup, 1, "helicopter"), []);
  assert.deepEqual(findRules(lookup, 1, "what is the").map((r) => r.id), []);
});

test("groupRules separates what applies, what depends and what does not, and leaves out empty groups", () => {
  assert.deepEqual(groupRules(lookup).map((g) => [g.applies, g.rules.length]), [["yes", 1], ["depends", 1], ["no", 1]]);
  assert.deepEqual(groupRules([lookup[0]]).map((g) => g.applies), ["yes"]);
});

test("a long unchanged stretch is cut, keeping the words next to a change", () => {
  const long = Array.from({ length: 60 }, (_, i) => `w${i}`).join(" ") + " ";
  assert.deepEqual(shorten([["both", long], ["only", "90 "], ["both", "days "]], 3), [["both", "… w57 w58 w59 "], ["only", "90 "], ["both", "days "]]);
  assert.deepEqual(shorten([["only", "a "], ["both", long], ["only", "b "]], 3)[1], ["both", "w0 w1 w2 … w57 w58 w59 "]);
  assert.deepEqual(shorten([["only", "a "], ["both", long]], 3)[1], ["both", "w0 w1 w2 …"]);
  assert.deepEqual(shorten([["only", long]], 3), [["only", long]]);
});

test("monthYear writes an edition out", () => assert.equal(monthYear("2025-03"), "March 2025"));

test("the comparison's summary is sent with the checks and comes back from what was saved", () => {
  const summary = { standard: "Request for Bids Goods", edition: "2023-07", laterEditions: ["2025-03"], clauses: ["ITB 3"], count: 1, partsNotFound: [] };
  const reading = { entry: {}, words: [], deadlines: {}, blanks: [], missing: [], isBiddingDocument: true, source: { kind: "file", title: "a.pdf" }, clauses: { standard: null, later: [], parts: [], differences: [], summary } } as BiddingReading;
  const form = fillBidding(blankBiddingForm("RFB"), reading);
  assert.deepEqual(biddingFormToBody(form).clauses, summary);
  assert.deepEqual(biddingEntryToForm(blankBiddingForm("RFB"), { clauses: summary }).clauses, summary);
  assert.equal(biddingFormToBody(blankBiddingForm("RFB")).clauses, undefined);
});

test("a source reads in words: its label, else the document, edition and paragraph", () => {
  assert.equal(sourceText({ recordId: "ppsd:P1:2", label: "PPSD record, version 2" }), "PPSD record, version 2");
  assert.equal(sourceText({ recordId: "ppsd:P1:2" }), "ppsd:P1:2");
  assert.equal(sourceText({ document: "Roads report", edition: "Roads (P1)", paragraph: "Lessons" }), "Roads report, Roads (P1), Lessons");
});

test("suggested dates fill the blanks and keep what the specialist typed", () => {
  const found = [{ name: "Tender notice", planned: "2025-01-01", plannedSource: "the published plan" }, { name: "Contract award", actual: "2025-05-20", actualSource: "the award records" }];
  assert.deepEqual(startingMilestones([{ name: "Contract award", planned: "2025-04-01", actual: "2025-05-22" }, { name: "Site handover" }], found), [
    { name: "Tender notice", planned: "2025-01-01", plannedSource: "the published plan" }, { name: "Contract award", planned: "2025-04-01", actual: "2025-05-22" }, { name: "Site handover" }]);
  assert.deepEqual(startingMilestones([{ name: "Contract award", planned: "2025-04-01" }], found)[1], { name: "Contract award", planned: "2025-04-01", actual: "2025-05-20", actualSource: "the award records" });
});
