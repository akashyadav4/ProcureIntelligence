import assert from "node:assert/strict";
import { test } from "node:test";
import { canShowRange, codeLabel, formatMoney, hasReached, monthAxis, monthsLabel, planListSchema, planningUrl, planSchema } from "./plan-data";

const plan = {
  id: "PL-001", name: "Rural roads package 2", country: "AA", step: "decide", status: "in_progress", delay_risk: "medium", target_date: "2027-06-30",
  owner: { id: "usr_07", name: "Sample User" }, shared: false, updated_at: "2027-01-12T09:30:00Z",
};

test("reads the contract's own examples and refuses unknown states", () => {
  assert.equal(planListSchema.safeParse({ items: [plan], next_cursor: null }).success, true);
  assert.equal(planSchema.safeParse({ ...plan, project_id: "P-1001", sector: "transport", method: null, planned_duration_months: null }).success, true);
  assert.equal(planListSchema.safeParse({ items: [{ ...plan, step: "publish" }], next_cursor: null }).success, false);
});

test("knows the steps a plan has reached, and where a project keeps its plans", () => {
  assert.equal(hasReached({ step: "understand" }, "decide"), false);
  assert.equal(hasReached({ step: "review" }, "decide"), true);
  assert.equal(planningUrl("a b"), "/workspace?project=a%20b&tab=planning");
});

test("writes codes, months and money for people", () => {
  assert.equal(codeLabel("open_international"), "Open international");
  assert.equal(monthsLabel({ low: 8, high: 11 }), "8 to 11 months");
  assert.equal(monthsLabel({ low: 1, high: 1 }), "1 month");
  assert.equal(formatMoney({ amount: "4200000.00", currency: "USD" }), "US$4,200,000");
  assert.equal(formatMoney({ amount: "16.50", currency: "INR" }), "INR 16.5");
  assert.equal(formatMoney({ amount: "", currency: "USD" }), "Not reported");
});

test("holds the range back for small groups and keeps every value on the axis", () => {
  const known = { planned_months: 10, predicted: { low: 8, high: 11 } };
  assert.equal(canShowRange({ ...known, comparable_project_count: 19 }), false);
  assert.equal(canShowRange({ ...known, comparable_project_count: 20 }), true);
  assert.equal(canShowRange({ ...known, comparable_project_count: 1 }, 20), true);
  assert.equal(canShowRange({ ...known, predicted: null, comparable_project_count: 20 }), false);
  for (const values of [[1, 1], [7, 11], [14, 9], [40, 61], [200, 3]]) {
    const { end, ticks } = monthAxis(values);
    assert.ok(end >= Math.max(...values));
    assert.ok(ticks.length <= 7);
    assert.equal(ticks.at(-1), end);
  }
});
