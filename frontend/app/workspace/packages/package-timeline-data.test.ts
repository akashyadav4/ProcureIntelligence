import assert from "node:assert/strict";
import { test } from "node:test";
import { milestoneDateScale, milestonePredictions, milestoneProgress, procurementTimelineSchema, projectTimelinesSchema, stageTiming, summarizeSchedule, timelineStageName } from "./package-timeline-data";

test("distinguishes recorded delay from missing actual dates and ended contracts", () => {
  const milestone = { key: "signing", label: "Signing", plannedDate: "2026-02-01", actualDate: null };
  assert.equal(milestoneProgress(milestone).label, "Actual date not recorded");
  assert.equal(milestoneProgress({ ...milestone, actualDate: "2026-01-31" }).label, "1 day early");
  assert.equal(milestoneProgress({ ...milestone, plannedDate: null }).label, "Dates not recorded");
});

test("scales calendar dates and validates the response", () => {
  assert.equal(milestoneDateScale([]), null);
  for (const dates of [["2025-11-28"], ["2025-07-22", "2028-09-25"]]) {
    const scale = milestoneDateScale(dates)!;
    assert.ok(scale.start < Date.parse(dates[0]));
    assert.ok(scale.end > Date.parse(dates.at(-1)!));
    assert.equal(scale.ticks.length, 5);
  }
  assert.equal(projectTimelinesSchema.safeParse({ projectId: "P176429", count: 0, packages: [] }).success, true);
  assert.equal(projectTimelinesSchema.safeParse({ projectId: "P176429", count: 0, packages: [{ packageId: "wrong" }] }).success, false);
});

test("derives milestone dates from actual anchors without using planned dates or stage end dates", () => {
  const stage = { key: "tender_to_signing", label: "Tender to signing", status: "in_progress", plannedDays: 172, actualDays: null, predictedDays: 522, start: "2025-11-28", end: "2026-01-31", note: null };
  const timeline = { contractEnded: false, stages: [stage, { ...stage, key: "signing_to_completion", label: "Signing to completion", status: "pending", predictedDays: 510 }], milestones: [
    { key: "notice", label: "Notice", actualDate: "2025-11-28", plannedDate: "2025-08-12" },
    { key: "signing", label: "Signing", actualDate: null, plannedDate: "2026-01-31" },
    { key: "completion", label: "Completion", actualDate: null, plannedDate: "2027-01-31" },
  ] };
  const predictions = milestonePredictions(timeline);
  assert.equal(predictions.signing.date, "2027-05-04");
  assert.equal(predictions.completion.date, "2028-09-25");
  assert.equal(predictions.completion.steps.length, 2);
  assert.equal(predictions.opening, undefined);
  assert.deepEqual(milestonePredictions({ ...timeline, contractEnded: true }), {});
  assert.deepEqual(milestonePredictions({ ...timeline, milestones: timeline.milestones.map((item) => ({ ...item, actualDate: null })) }), {});
  const signed = milestonePredictions({ ...timeline, milestones: timeline.milestones.map((item) => item.key === "signing" ? { ...item, actualDate: "2026-02-01" } : item) });
  assert.equal(signed.signing, undefined);
  assert.equal(signed.completion.steps[0].start, "2026-02-01");
  assert.equal(signed.completion.steps.length, 1);
  assert.deepEqual(milestonePredictions({ ...timeline, stages: timeline.stages.map((item) => ({ ...item, predictedDays: null })) }), {});
});

test("uses the API's milestone predictions and accepts a plan without a row match", () => {
  const timeline = procurementTimelineSchema.parse({
    packageId: "P181295/SB-HCC-458890-CS-CDS", projectId: "P181295", asOf: "2026-12-09", status: "active", contractEnded: false,
    plan: { docId: "40138338", date: "2026-11-10", url: "https://documents.worldbank.org/plan.pdf", locatedBy: null },
    stages: [], caveats: [],
    milestones: [
      { key: "evaluation", label: "Evaluation", plannedDate: null, actualDate: null, predictedDate: "2027-03-11" },
      { key: "signing", label: "Signing", plannedDate: null, actualDate: "2025-01-15", predictedDate: null, actualDays: -94 },
      { key: "completion", label: "Completion", plannedDate: null, actualDate: null, predictedDate: "2027-01-15" },
    ],
  });
  assert.deepEqual(milestonePredictions(timeline), {
    evaluation: { date: "2027-03-11", steps: [] },
    completion: { date: "2027-01-15", steps: [] },
  });
  assert.deepEqual(milestonePredictions({ ...timeline, contractEnded: true }), {});
});

test("uses only completed actual versus planned and running actual versus predicted for delay", () => {
  const stage = { key: "test", label: "Test", status: "completed", plannedDays: 20, actualDays: 25, predictedDays: 10, start: "2026-02-01", end: "2026-02-26", note: null };
  const completed = stageTiming(stage, "2026-03-01");
  assert.equal(completed.delayDays, 5);
  assert.equal(completed.predictedDays, null);
  assert.equal(completed.actualDays, 25);
  assert.equal(stageTiming({ ...stage, actualDays: 15 }, "2026-03-01").delayDays, 0);
  assert.equal(stageTiming({ ...stage, actualDays: 20 }, "2026-03-01").delayDays, 0);
  const running = stageTiming({ ...stage, status: "in_progress", actualDays: 999 }, "2026-02-13");
  assert.equal(running.actualDays, 12);
  assert.equal(running.delayDays, 2);
  assert.equal(running.delayBasis, "predicted");
  assert.equal(stageTiming({ ...stage, status: "in_progress", start: null }, "2026-02-13").actualDays, null);
  assert.equal(stageTiming({ ...stage, status: "in_progress", start: "2026-03-01" }, "2026-02-13").actualDays, null);
  assert.equal(stageTiming({ ...stage, status: "pending" }, "2026-03-01").delayDays, 0);
  assert.equal(stageTiming({ ...stage, status: "in_progress", predictedDays: null }, "2026-02-13").delayDays, 0);
  assert.equal(stageTiming({ ...stage, status: "in_progress" }, "2026-02-13", true).predictedDays, null);
});

test("summarizes recorded, forecast, and unconfirmed delays", () => {
  const parsed = projectTimelinesSchema.parse({ projectId: "project", count: 1, packages: [{
    packageId: "package", projectId: "project", asOf: "2026-02-25", status: "active", contractEnded: false, plan: null, caveats: [],
    stages: [{ key: "tender_to_signing", label: "Tender to signing", status: "in_progress", plannedDays: 20,
      actualDays: null, predictedDays: 35, start: "2026-01-05", end: null, note: null }],
    milestones: [
      { key: "draft", label: "Draft", plannedDate: null, actualDate: null },
      { key: "notice", label: "Tender notice", plannedDate: "2026-01-01", actualDate: "2026-01-05" },
      { key: "opening", label: "Open bids", plannedDate: "2026-01-20", actualDate: null },
      { key: "signing", label: "Sign contract", plannedDate: "2026-02-01", actualDate: null },
      { key: "completion", label: "Complete contract", plannedDate: "2026-04-01", actualDate: null },
    ],
  }] });
  const timeline = parsed.packages[0];
  const review = summarizeSchedule(timeline);
  assert.equal(review.nextMilestone?.key, "opening");
  assert.deepEqual(review.delays.map(({ key, kind, plannedDate }) => [key, kind, plannedDate]), [
    ["notice", "recorded", "2026-01-01"], ["opening", "unconfirmed", "2026-01-20"], ["signing", "forecast", "2026-02-01"],
  ]);
  assert.equal(review.delays.find(({ kind }) => kind === "forecast")?.days, 8);
  assert.equal(summarizeSchedule({ ...timeline, contractEnded: true }).nextMilestone, undefined);
  assert.equal(summarizeSchedule({ ...timeline, contractEnded: true }).delays.length, 1);
});

test("names stages by their destination", () => {
  assert.equal(timelineStageName("Draft documents to tender notice"), "Tender notice");
  assert.equal(timelineStageName("Tender notice to award"), "Award");
  assert.equal(timelineStageName("Award to contract signing"), "Contract signing");
  assert.equal(timelineStageName("Contract signing to completion"), "Completion");
  assert.equal(timelineStageName("Initial selection"), "Initial selection");
});
