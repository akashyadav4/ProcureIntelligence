import assert from "node:assert/strict";
import { test } from "node:test";
import { changeOf, nameOf, show, ticksTo } from "./dashboard-data";

test("a change says how much, which way and whether it is good news", () => {
  assert.deepEqual(changeOf({}, { now: 50, before: 40 }), { way: "up", badge: "+25%", tone: undefined, text: "10 more" });
  assert.deepEqual(changeOf({ unit: "months", better: "down" }, { now: 9, before: 10 }), { way: "down", badge: "−10%", tone: "good", text: "Better: 1 month less" });
  assert.deepEqual(changeOf({ unit: "percent", better: "down" }, { now: 24, before: 21 }), { way: "up", badge: "+3 pts", tone: "bad", text: "Worse: 3 points more" });
});

test("a change is left out or plain when there is nothing to compare", () => {
  assert.equal(changeOf({}, { now: 5, before: null }), null);
  assert.equal(changeOf({}, { now: 5, before: 0 })?.badge, "New");
  assert.equal(changeOf({}, { now: 5.02, before: 5 })?.way, "same");
});

test("figures, months and axis steps read well", () => {
  assert.equal(show(104_500_000, "usd"), "$104.5M");
  assert.equal(show(8.94, "months"), "8.9 months");
  assert.deepEqual(nameOf("2026-03"), { short: "Mar", long: "Mar 2026" });
  assert.deepEqual(nameOf("2026-Q1"), { short: "Q1", long: "Q1 2026" });
  assert.deepEqual(ticksTo(11.2), [0, 3, 6, 9, 12]);
  assert.deepEqual(ticksTo(0), [0, 0.25, 0.5, 0.75, 1]);
});
