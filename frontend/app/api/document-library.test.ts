import assert from "node:assert/strict";
import { test } from "node:test";
import { countTypes, searchDocuments } from "../(spaces)/documents/library-search";
import { documentCounts, documentLibrary } from "./document-library";

const listed = (id: string, type: string | null, date: string, project_id = "P1") => ({ id, name: `Kenya ${type ?? "paper"}`, type, project_id, updated_at: `${date}T00:00:00Z`, url: `https://example.org/${id}` });
const pages: Record<string, unknown> = {
  "/v1/documents?limit=200": { items: [listed("1", "Procurement Plan", "2026-05-01"), listed("2", "Progress Report", "2026-04-01")], next_cursor: "next" },
  "/v1/documents?limit=200&cursor=next": { items: [listed("3", null, "2020-01-01"), listed("4", "Procurement Plan", "2019-01-01", "P2")], next_cursor: null },
  "/v1/portfolio?view=ttl&projectId=P1": { activities: [{ package_id: "P1/A", description: " Drilling a borehole ", evidence_id: "1", plan_status: "Signed" }, { package_id: "P1/B", reference: "B", evidence_id: null }] },
  "/v1/geospatial/projects/P1/implementation": {
    latestDevelopment: { observations: [{ evidenceId: "2", evidencePage: 7, statement: "The plant is complete.", activity: "Plant" }] },
    history: { reports: [{ evidenceId: "2", ratings: { overall_risk: "Moderate", other: null } }] },
    warnings: [{ evidenceId: "1", title: "Signing is overdue", packageId: "P1/A" }, { evidenceId: null, title: "No award" }],
  },
};
const ask = async (path: string) => (pages[path] ? Response.json(pages[path]) : Response.json({}, { status: 503 }));

test("documents are counted over every page, in all and by project", async () => {
  assert.deepEqual(await (await documentCounts(ask)).json(), { total: 4, projects: { P1: 3, P2: 1 } });
  assert.equal((await documentCounts(async () => Response.json({}, { status: 503 }))).status, 503);
});

test("each document carries what was read from it, and says when that could not be read", async () => {
  const { items } = await (await documentLibrary(ask)).json();
  assert.deepEqual(items.map((item: { evidence: unknown[] | null }) => item.evidence?.length ?? null), [2, 2, 0, null]);
  assert.deepEqual(items[0].evidence, [{ kind: "package", text: "Drilling a borehole", detail: "Plan status: Signed" }, { kind: "risk", text: "Signing is overdue", detail: "Drilling a borehole" }]);
  assert.equal(items[1].evidence[1].text, "Overall risk: Moderate");
  assert.equal((await (await documentLibrary(ask, new URLSearchParams({ project_id: "P2" }))).json()).items.length, 1);
});

test("a topic finds documents by their evidence, and keeps only the evidence about it", async () => {
  const { items } = await (await documentLibrary(ask)).json();
  const none = { topic: "", type: "", code: "", from: "", to: "", evidence: "" };
  const ids = (filters: object) => searchDocuments(items, { ...none, ...filters }).map(({ document }) => document.id);
  assert.deepEqual(ids({}), ["1", "2", "3", "4"]);
  assert.deepEqual(searchDocuments(items, { ...none, topic: "Plant complete" }).map(({ document, relevant }) => [document.id, relevant?.length]), [["2", 1]]);
  assert.deepEqual(ids({ type: "none" }), ["3"]);
  assert.deepEqual(ids({ code: "p2" }), ["4"]);
  assert.deepEqual(ids({ from: "2020-01-01", to: "2026-04-01" }), ["2", "3"]);
  assert.deepEqual(ids({ evidence: "yes" }), ["1", "2"]);
  assert.deepEqual(countTypes(items), [["Procurement Plan", 2], ["none", 1], ["Progress Report", 1]]);
});
