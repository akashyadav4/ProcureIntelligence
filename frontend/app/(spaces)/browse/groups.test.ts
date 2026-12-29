import assert from "node:assert/strict";
import { test } from "node:test";
import { browseUrl, groupBy, type BrowseProject } from "./groups";

const project = (projectId: string, sector: string | null, themes: string[]) => ({ projectId, sector, themes: themes.map((name) => ({ name })), country: { code: "KH", name: "Cambodia", region: "" } }) as BrowseProject;
const projects = [project("P000001", null, []), project("P000002", "water", ["Climate", "Climate", "Jobs"]), project("P000003", "transport", ["Climate"])];
const shape = (way: Parameters<typeof groupBy>[0]) => groupBy(way, projects).map(({ name, items }) => [name, items.length]);

test("a project is once in each of its themes, and the unplaced ones come last", () => {
  assert.deepEqual(shape("theme"), [["Climate", 2], ["Jobs", 1], ["Theme not reported", 1]]);
  assert.deepEqual(shape("sector"), [["Transport", 1], ["Water", 1], ["Sector not reported", 1]]);
  assert.deepEqual(shape("region"), [["Region not reported", 3]]);
});

test("a group has its own address", () => {
  assert.equal(browseUrl(), "/browse");
  assert.equal(browseUrl("theme", "Food & jobs"), "/browse?by=theme&in=Food+%26+jobs");
});
