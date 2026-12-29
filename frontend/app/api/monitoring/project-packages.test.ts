import assert from "node:assert/strict";
import { test } from "node:test";
import { isCatalogProject, isProjectRecord, type ProjectRecord } from "@/app/workspace/monitoring/monitoring-data";
import { lacksPackages, packageRecord, withCounts, withPackageList } from "./project-packages";

const project = { projectId: "P100001", name: "Dummy water project", country: { code: "KE", name: "Kenya", region: "Africa" }, commitmentUsd: null, approvedOn: null, closingDate: "2027-01-31", lendingInstrument: null, status: "Active" };
const item = (id: string, status: string, deadline_on: string | null = null) => ({ package_id: `P100001/${id}`, project_id: "P100001", description: "Dummy", category: "Works", method_code: "RFB", status, first_notice_on: null, deadline_on, signed_on: null });
const packages = [item("A", "awarded"), item("B", "unknown", "2027-01-05"), item("C", "unknown", "2020-01-05"), { ...item("D", "awarded"), project_id: "P100002" }];

test("puts a project's own packages in the shape the project pages read", () => {
  const card = withCounts(project, packages);
  assert.ok(isCatalogProject(card));
  assert.deepEqual(card.packages, { active: 2, finished: 1, replaced: 0, stale: 0 });
  const record = withPackageList(project, packages, "2026-12-28") as unknown as ProjectRecord;
  assert.ok(isProjectRecord(record, "P100001"));
  assert.deepEqual(record.packageList.map(({ phase }) => phase), ["award", "bidding", null]);
  assert.equal(record.procurement.bidding, 1);
});

test("does not count a cancelled or planned package as active", () => {
  const more = [...packages, item("E", "cancelled"), item("F", "planned"), item("G", "open", "2027-01-05")];
  assert.deepEqual(withCounts(project, more).packages, { active: 3, finished: 1, replaced: 0, stale: 0 });
});

test("leaves a full record alone and does not make up a package", () => {
  assert.equal(lacksPackages({ ...project, packages: {} }), false);
  assert.equal(lacksPackages(project), true);
  assert.equal(packageRecord("P100001/Z", [project], packages, "2026-12-28"), undefined);
  assert.equal(packageRecord("P100001/A", [project], packages, "2026-12-28")?.projectName, "Dummy water project");
});
