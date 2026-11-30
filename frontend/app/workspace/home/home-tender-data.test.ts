import assert from "node:assert/strict";
import { test } from "node:test";
import { milestoneWeeks, nextPlannedMilestone, trackedPlan } from "./home-tender-data";

test("groups only tracked milestones into four weeks and counts each open package once", () => {
  const row = (date: string, tracked = true, needsReview = false) => ({ date, needsReview, tracked });
  const today = Date.UTC(2026, 11, 30);
  const weeks = milestoneWeeks([
    row("2026-12-29"), row("2026-12-30", true, true), row("2027-01-03"),
    row("2027-01-04"), row("2027-01-04", false, true), row("2027-01-24"), row("2027-01-25"), row(""),
  ], today);
  assert.deepEqual(weeks.map(({ rows, open }) => [rows.length, open]), [[2, 1], [1, 0], [0, 0], [1, 0]]);
  assert.equal(weeks[0].start, today);
  assert.equal(weeks[1].start, Date.UTC(2027, 0, 4));
});

test("uses the next upcoming plan date after the last recorded milestone", () => {
  const plan = trackedPlan({ contractEnded: false, plan: null, milestones: [
    { key: "draft", label: "Draft", plannedDate: "2026-12-01", actualDate: null },
    { key: "notice", label: "Tender notice", plannedDate: "2026-11-20", actualDate: "2026-11-20" },
    { key: "opening", label: "Bid opening", plannedDate: "2026-11-24", actualDate: null },
    { key: "evaluation", label: "Evaluation", plannedDate: "2026-12-07", actualDate: null },
    { key: "signing", label: "Contract signing", plannedDate: "2026-12-11", actualDate: null },
  ] });
  assert.deepEqual(nextPlannedMilestone(plan, "2026-11-25"), { kind: "planned", date: "2026-12-07", label: "Evaluation" });
  assert.deepEqual(nextPlannedMilestone(plan, "2026-12-08"), { kind: "planned", date: "2026-12-11", label: "Contract signing" });
  assert.deepEqual(nextPlannedMilestone(plan, "2026-12-12"), { kind: "none" });
  assert.deepEqual(nextPlannedMilestone({ ...plan, contractEnded: true }, "2026-11-25"), { kind: "none" });
  assert.deepEqual(nextPlannedMilestone({ ...plan, milestones: [] }, "2026-11-25"), { kind: "unavailable" });
  assert.deepEqual(nextPlannedMilestone({ ...plan, milestones: [], hasPlan: true }, "2026-11-25"), { kind: "missing" });
});
