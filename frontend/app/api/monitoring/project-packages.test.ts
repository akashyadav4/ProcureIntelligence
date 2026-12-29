import assert from "node:assert/strict";
import { test } from "node:test";
import { isCatalogProject, isProjectRecord, type ProjectRecord } from "@/app/workspace/monitoring/monitoring-data";
import { lacksPackages, packageRecord, packageStates, projectDocuments, withCounts, withPackageList } from "./project-packages";

const project = { projectId: "P100001", name: "Dummy water project", country: { code: "KE", name: "Kenya", region: "Africa" }, commitmentUsd: null, approvedOn: null, closingDate: "2027-01-31", lendingInstrument: null, status: "Active" };
const item = (id: string, status: string, deadline_on: string | null = null) => ({ package_id: `P100001/${id}`, project_id: "P100001", description: "Dummy", category: "Works", method_code: "RFB", status, first_notice_on: null, deadline_on, signed_on: null });
const packages = [item("A", "awarded"), item("B", "unknown", "2027-01-05"), item("C", "unknown", "2020-01-05"), { ...item("D", "awarded"), project_id: "P100002" }];

test("puts a project's own packages in the shape the project pages read", () => {
  const card = withCounts(project, packages);
  assert.ok(isCatalogProject(card));
  assert.deepEqual(card.packages, { active: 3, finished: 0, replaced: 0, stale: 0 });
  const record = withPackageList(project, packages) as unknown as ProjectRecord;
  assert.ok(isProjectRecord(record, "P100001"));
  assert.deepEqual(record.packageList.map(({ phase }) => phase), ["contract", "bidding", "bidding"]);
  assert.equal(record.procurement.bidding, 2);
});

test("does not count a cancelled or planned package as active", () => {
  const more = [...packages, item("E", "cancelled"), item("F", "planned"), item("G", "open", "2027-01-05"), item("H", "open")];
  assert.deepEqual(withCounts(project, more).packages, { active: 4, finished: 0, replaced: 0, stale: 0 });
});

test("leaves a full record alone and does not make up a package", () => {
  assert.equal(lacksPackages({ ...project, packages: {} }), false);
  assert.equal(lacksPackages(project), true);
  assert.equal(packageRecord("P100001/Z", [project], packages), undefined);
  assert.equal(packageRecord("P100001/A", [project], packages)?.projectName, "Dummy water project");
});

test("a package has the state the backend gives it, and a signed contract stays active until it is recorded as finished", async () => {
  const reply = { packages: [{ packageId: "P100001/A", status: "finished", plan: {} }, { packageId: "P100001/C", status: "stale", plan: null }] };
  const states = await packageStates(async (path) => (path === "/v1/projects/P100001/package-timelines" ? Response.json(reply) : new Response(null, { status: 501 })), ["P100001", "P100002"]);
  assert.deepEqual(withCounts(project, packages, states).packages, { active: 1, finished: 1, replaced: 0, stale: 1 });
  const { packageList } = withPackageList(project, packages, states);
  assert.deepEqual(packageList.map(({ status, phase }) => [status, phase]), [["finished", "completion"], ["active", "bidding"], ["stale", "evaluation"]]);
  assert.equal(withCounts(project, [{ ...item("A", "awarded"), plan_status: "Completed" }]).packages.finished, 1);
});

test("reads every page of a project's documents", async () => {
  const pages: Record<string, unknown> = { "": { items: [{ id: "2", name: "Plan", type: "Procurement Plan", updated_at: "2026-08-17T00:00:00Z", url: "https://example.org/2" }], next_cursor: "MQ" }, MQ: { items: [{ id: "1" }], next_cursor: null } };
  const found = await projectDocuments(async (path) => Response.json(pages[new URL(path, "http://backend").searchParams.get("cursor") ?? ""]), "P100001");
  assert.deepEqual(found?.map(({ docId, date }) => [docId, date]), [["2", "2026-08-17"], ["1", null]]);
  assert.equal(await projectDocuments(async () => new Response(null, { status: 501 }), "P100001"), undefined);
});
