import assert from "node:assert/strict";
import { test } from "node:test";
import { readFilters, searchUrl } from "./filters";

test("filters survive the trip through the page address", () => {
  const url = searchUrl("water & roads", "project", { country: "KH", sector: "water", year: "2024" });
  assert.equal(url, "/assistant/search?q=water+%26+roads&type=project&country=KH&sector=water&year=2024");
  assert.deepEqual(readFilters(new URL(url, "http://localhost").searchParams), { country: "KH", sector: "water", year: "2024" });
  assert.equal(searchUrl("water"), "/assistant/search?q=water");
});

test("values the search could not use are left out", () => {
  assert.deepEqual(readFilters(new URLSearchParams("country=Cambodia&sector=a+b&year=soon&language=French")), {});
  assert.deepEqual(readFilters(new URLSearchParams("country=kh&document_type=evaluation-report")), { country: "KH", document_type: "evaluation-report" });
});
