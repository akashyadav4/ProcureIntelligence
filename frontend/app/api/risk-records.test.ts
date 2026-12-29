import assert from "node:assert/strict";
import { test } from "node:test";
import { risksSchema } from "@/app/(spaces)/shared/contract";
import { causeGrid, causesOf, countLevels, highestRated, percentText, ratingStep, riskItems } from "@/app/(spaces)/shared/risk-causes";
import { riskRecords } from "./risk-records";

const warning = { warningId: "w1", rule: "completion_overdue", title: "Contract completion is overdue", reason: "It was planned for 2024-01-01.", severity: "medium", riskDimension: "schedule", packageId: "P100001/A", raisedOn: "2024-01-02", evidenceId: "1" };
const report = (reportNo: number, reportedOn: string, overall_risk: string | null) => ({ reportNo, reportedOn, evidenceId: "9", ratings: { overall_risk } });
const replies: Record<string, unknown> = {
  "/v1/projects": { projects: [{ projectId: "P100001", name: "Water", country: { code: "KE", name: "Kenya" }, commitmentUsd: 200 }, { projectId: "P100002", name: "Roads", country: null }] },
  "/v1/risk": { items: [], unavailable: [{ item: "risk", reason: "There is no risk model yet." }] },
  "/v1/portfolio": { disbursement: [{ projectId: "P100001", actualToDateUsd: 150, asOf: "2024-03-01" }] },
  "/v1/projects/P100001/package-timelines": { packages: [
    { packageId: "P100001/A", status: "finished", plan: {} }, { packageId: "P100001/B", status: "active", plan: {} },
    { packageId: "P100001/C", status: "active", plan: null }, { packageId: "P100001/D", status: "cancelled", plan: {} },
  ] },
  "/v1/geospatial/records": { total: 2, items: [
    { package_id: "P100001/A", description: " Pipes ", plan_published_on: "2024-02-01" }, { package_id: "P100001/B", description: null, plan_published_on: "2023-02-01" },
  ] },
  "/v1/geospatial/projects/P100001/implementation": {
    history: { reports: [report(1, "2020-01-01", "Substantial"), report(2, "2021-01-01", "Moderate"), report(3, "2022-01-01", null)] },
    warnings: [warning, { ...warning, warningId: "w2", packageId: null, evidenceId: null, severity: "high", rule: "closing_date_passed", riskDimension: "implementation" }],
    documents: [{ evidenceId: "1", type: "Procurement Plan", publishedOn: "2024-02-01", url: "https://example.org/plan" }],
  },
};
const ask = async (path: string) => {
  const found = replies[path.split("?")[0]];
  return found ? Response.json(found) : new Response(null, { status: 503 });
};
const load = async (from = ask) => risksSchema.parse(await (await riskRecords(from)).json());

test("puts the risks and figures of each project together, and says which project could not be read", async () => {
  const { items: [water, roads], unavailable } = await load();
  assert.equal(water.rating?.value, "Moderate");
  assert.deepEqual([water.paid, water.finished], [{ percent: 75, as_of: "2024-03-01" }, { done: 1, total: 2, as_of: "2024-02-01" }]);
  assert.deepEqual(water.warnings.map(({ package_name, source }) => [package_name, source?.url]), [["Pipes", "https://example.org/plan"], [null, undefined]]);
  assert.deepEqual([water.loaded, roads.loaded], [true, false]);
  assert.equal(unavailable?.[0].reason, "There is no risk model yet.");
});

test("a project keeps its risks when the money paid cannot be read", async () => {
  const { items: [water] } = await load(async (path) => (path.startsWith("/v1/portfolio") ? new Response(null, { status: 503 }) : ask(path)));
  assert.deepEqual([water.paid, water.warnings.length], [null, 2]);
});

test("a backend that cannot give any project's risk is reported, not shown as no risk", async () => {
  const response = await riskRecords(async (path) => (path.startsWith("/v1/geospatial/projects/") ? new Response(null, { status: 501 }) : ask(path)));
  assert.equal(response.status, 501);
});

test("a level lists its causes, the most common first, with their share", async () => {
  const { items } = await load();
  const [late, passed] = riskItems(items);
  const all = [late, { ...late, id: "w3" }, { ...late, id: "w4", rule: "brand_new_rule", title: "Something new" }, passed];
  assert.deepEqual(countLevels(all), { high: 1, medium: 3, low: 0 });
  assert.deepEqual(causesOf(all, "medium").map(({ label, items, percent }) => [label, items.length, percent]), [["Contract not recorded as finished", 2, 67], ["Something new", 1, 33]]);
  assert.deepEqual(causesOf(all, "high").map(({ kind }) => kind), ["Delivery"]);
  assert.deepEqual(causesOf(all, "low"), []);
});

test("a small share is not shown as nothing, and a part is not shown as all", () => {
  assert.deepEqual([percentText(1, 300), percentText(299, 300), percentText(0, 3), percentText(3, 3)], ["less than 1%", "over 99%", "0%", "100%"]);
});

test("the map counts each cause at each level, and a rating outside the scale has no place on the gauge", () => {
  const items = [["late", "high"], ["late", "low"], ["award", "medium"], ["late", "low"]].map(([rule, severity]) => ({ rule, severity, title: rule })) as Parameters<typeof causeGrid>[0];
  assert.deepEqual(causeGrid(items), [
    { rule: "late", label: "late", total: 3, counts: { high: 1, medium: 0, low: 2 } }, { rule: "award", label: "award", total: 1, counts: { high: 0, medium: 1, low: 0 } },
  ]);
  assert.deepEqual(["low", "Moderate", "Substantial", "HIGH", "Unknown"].map(ratingStep), [0, 1, 2, 3, -1]);
  const projects = ["Moderate", null, "Substantial"].map((value, index) => ({ name: String(index), rating: value && { value } })) as Parameters<typeof highestRated>[0];
  assert.equal(highestRated(projects)?.name, "2");
  assert.equal(highestRated([]), undefined);
});
