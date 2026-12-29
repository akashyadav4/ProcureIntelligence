import assert from "node:assert/strict";
import { test } from "node:test";
import { isCatalogProject } from "@/app/workspace/monitoring/monitoring-data";
import { allRecords, mapRecords } from "./map-records";

const project = { projectId: "P100001", name: "Dummy water project", country: { code: "KE", name: "Kenya", region: "Africa" }, commitmentUsd: null, approvedOn: null, closingDate: null, lendingInstrument: null, status: "Active", packages: 450 };
const items: Record<string, Record<string, unknown>[]> = {
  projects: [project],
  locations: [{ location_id: "L1", project_id: "P100001" }],
  packages: Array.from({ length: 450 }, (_, i) => ({ package_id: `P100001/${i}`, project_id: "P100001", status: i < 100 ? "awarded" : "open", plan_status: i < 100 ? "Completed" : null, first_notice_on: "2026-01-05" })),
};
const ask = async (path: string) => {
  const query = new URL(path, "http://backend").searchParams;
  const all = items[query.get("type")!];
  const offset = Number(query.get("offset"));
  return Response.json({
    total: all.length,
    items: all.slice(offset, offset + Number(query.get("limit"))),
    documents: [{ evidenceId: offset ? "later-page" : "first-page" }],
  });
};

test("reads every page of the records", async () => {
  const { items: found } = await allRecords(ask, "packages");
  assert.equal(found.length, 450);
  assert.equal(new Set(found.map(({ package_id }) => package_id)).size, 450);
});

test("gives the screens projects with their package counts", async () => {
  const map = await (await mapRecords(ask, new URLSearchParams({ country: "KE" }))).json();
  assert.ok(isCatalogProject(map.projects[0]));
  assert.deepEqual(map.projects[0].packages, { active: 350, finished: 100, replaced: 0, stale: 0 });
  assert.equal(map.locations.length, 1);
  assert.deepEqual(map.documents, [{ evidenceId: "first-page" }, { evidenceId: "later-page" }]);
});

test("gives back a reply that is not a page", async () => {
  const response = await mapRecords(async () => new Response(null, { status: 503 }), new URLSearchParams());
  assert.equal(response.status, 503);
});
