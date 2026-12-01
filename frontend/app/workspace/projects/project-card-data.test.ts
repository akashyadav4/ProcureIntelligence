import assert from "node:assert/strict";
import { test } from "node:test";
import { projectClosesSoon, summarizeProjectWork } from "./project-card-data";

test("counts open tracked packages and selects the earliest upcoming dated milestone", () => {
  const packageWith = (name: string, date: string, attentionCount: number, verifyCount: number, review?: object) => ({
    item: { name }, attentionCount, verifyCount, query: "id=" + name, review,
    schedule: { kind: "planned" as const, date, label: "Signing" },
  });
  const work = summarizeProjectWork([
    packageWith("Past", "2026-11-24", 4, 2, {}),
    packageWith("Later", "2026-12-31", 0, 1, {}),
    packageWith("First", "2026-11-29", 0, 0),
  ], "2026-11-25");
  assert.deepEqual(work, {
    tracked: 3, attention: 2, unchecked: 1, next: { date: "2026-11-29", label: "Signing", packageName: "First" },
  });
  assert.equal(summarizeProjectWork([], "2026-11-25").next, undefined);
  assert.equal(projectClosesSoon("2027-02-23", "2026-11-25"), true);
  assert.equal(projectClosesSoon("2027-02-24", "2026-11-25"), false);
  assert.equal(projectClosesSoon("2026-11-24", "2026-11-25"), false);
});
