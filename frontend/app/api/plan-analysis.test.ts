import assert from "node:assert/strict";
import { test } from "node:test";
import { planAnalysisSchema } from "@/app/(spaces)/shared/contract";
import { median, planAnalysis } from "./plan-analysis";

const item = (id: string, more = {}) => ({ package_id: id, category: "Works", method_code: "RFB", plan_status: "Signed", estimated_usd: 100, contract_value_usd: null, duration_days: null, ...more });
const step = (packageId: string, daysLate: number | null) => ({ packageId, type: "signing", name: "Contract signed", plannedOn: "2024-01-01", actualOn: daysLate === null ? null : "2024-02-01", daysLate });
const letters = ["A", "B", "C", "D", "E"];
const portfolio = {
  activities: [
    ...letters.map((id, index) => item(id, { duration_days: (index + 1) * 10, plan_status: id === "A" ? "Completed" : "Signed" })),
    item("F", { category: "Goods", method_code: null, contract_value_usd: 150 }),
    item("G", { plan_status: "Canceled", duration_days: 999 }), item("H", { plan_status: null }),
  ],
  milestones: [...letters.map((id, index) => step(id, index * 5 - 5)), step("G", 900), step("F", null), { ...step("A", 3), type: "notice", name: "Procurement notice" }],
  documents: [{ type: "Procurement Plan", publishedOn: "2024-01-01", url: "https://example.org/old" }, { type: "Procurement Plan", publishedOn: "2025-01-01", url: "https://example.org/new" }],
};
const load = async (timelines?: unknown) => {
  const reply = await planAnalysis(async (path) => (path.startsWith("/v1/portfolio") ? Response.json(portfolio) : timelines ? Response.json(timelines) : new Response(null, { status: 501 })), new URLSearchParams({ project_id: "P1" }));
  return planAnalysisSchema.parse(await reply.json());
};

test("counts what is planned and signed, without cancelled packages and those outside a plan", async () => {
  const found = await load();
  assert.deepEqual(found.packages, { total: 6, finished: 1, estimated_usd: 600 });
  assert.deepEqual(found.signed, { count: 1, estimated_usd: 100, contract_usd: 150 });
  assert.deepEqual(found.tender, { days: 30, count: 5 });
  assert.equal(found.newest?.url, "https://example.org/new");
  assert.deepEqual(found.methods, [
    { name: "RFB", packages: 5, finished: 1, estimated_usd: 500, days: 30, timed: 5, signed: { count: 0, estimated_usd: 0, contract_usd: 0 }, signing: { late: 3, count: 5 } },
    { name: null, packages: 1, finished: 0, estimated_usd: 100, days: null, timed: 0, signed: { count: 1, estimated_usd: 100, contract_usd: 150 }, signing: { late: 0, count: 0 } },
  ]);
});

test("a step needs enough dates before it says how late it usually is", async () => {
  assert.deepEqual((await load()).steps, [{ name: "Contract signed", days_late: 5, late: 3, count: 5 }]);
});

test("the backend's own states decide what is planned and finished", async () => {
  const states = { packages: [["A", "finished", {}], ["B", "finished", {}], ["C", "cancelled", {}], ["D", "active", null]].map(([packageId, status, plan]) => ({ packageId, status, plan })) };
  const { packages } = await load(states);
  assert.deepEqual([packages.total, packages.finished], [4, 2]);
});

test("the middle of an even list is between its two middle values, and a project is needed", async () => {
  assert.equal(median([10, 1, 3, 4]), 4);
  assert.equal((await planAnalysis(async () => new Response(null))).status, 422);
});
