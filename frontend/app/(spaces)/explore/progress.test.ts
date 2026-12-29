import assert from "node:assert/strict";
import { test } from "node:test";
import { timeUsed } from "./progress";

test("the time used stays between 0 and 100, and needs both dates in order", () => {
  const now = Date.parse("2026-07-02");
  assert.equal(timeUsed("2026-01-01", "2026-12-31", now), 50);
  assert.equal(timeUsed("2020-01-01", "2021-01-01", now), 100);
  assert.equal(timeUsed("2027-01-01", "2028-01-01", now), 0);
  assert.equal(timeUsed(null, "2028-01-01", now), undefined);
  assert.equal(timeUsed("2028-01-01", "2027-01-01", now), undefined);
});
