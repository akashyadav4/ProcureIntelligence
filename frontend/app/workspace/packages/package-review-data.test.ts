import assert from "node:assert/strict";
import { test } from "node:test";
import { draftMissingFields, groupPackageActions, packageNextStepCounts, readPackageActions, type PackageActions } from "./package-review-data";

const finding = (id: string, applicability: "applies" | "insufficient_evidence"): PackageActions["findings"][number] => ({
  id, applicability, risk: "Risk", lesson: "Lesson", similarity: "Same method", reason: "Reason", past_source_ids: [], package_source_ids: [],
});
const review = (): PackageActions => ({
  package_id: "P1/A", project_id: "P1", unavailable_fields: [], sources: [],
  missing_fields: [{ field: "estimated_amount", reason: "No estimate", source_ids: [] }],
  findings: [finding("document-review", "insufficient_evidence"), finding("site-access", "applies")],
  actions: [{ finding_id: "site-access", title: "Confirm access", instruction: "Ask for a date." }],
});

test("keeps uncertain and rejected matches out of applicable actions", () => {
  const checked = review();
  checked.findings.push({ ...checked.findings[0], id: "rejected", applicability: "does_not_apply" });
  checked.actions.push({ finding_id: "rejected", title: "Rejected action", instruction: "Do this." });
  checked.actions.push({ finding_id: "unknown", title: "Unknown action", instruction: "Do this." });
  const grouped = groupPackageActions(checked);
  assert.deepEqual(grouped.actions.map(({ finding_id }) => finding_id), ["site-access"]);
  assert.deepEqual(grouped.toVerify.map(({ id }) => id), ["document-review"]);
});

test("uses the same counts for draft gaps, applicable actions, and lessons to verify", () => {
  const actions = review();
  actions.missing_fields.push({ field: "planned_notice_or_invitation_date", reason: "Missing date", source_ids: [] });
  const checked = readPackageActions("P1/A", actions);
  assert.ok(checked);
  const missing = draftMissingFields({ category: "Works", method: " ", tenderDate: "" });
  assert.deepEqual(packageNextStepCounts(missing, checked.summary), {
    gaps: ["Procurement method", "Planned tender date", "Estimated amount"], attentionCount: 4, verifyCount: 1,
  });
  assert.equal(readPackageActions("another-package", actions), undefined);
});

test("a backend without lessons says why there are no actions, and does not list it as a field of the plan", () => {
  const actions = { ...review(), unavailable_fields: [{ field: "findings", reason: "No past lessons are loaded." }, { field: "category", reason: "Not readable." }] };
  const checked = readPackageActions("P1/A", actions);
  assert.equal(checked?.noFindings, "No past lessons are loaded.");
  assert.deepEqual(checked?.review.unavailable_fields.map(({ field }) => field), ["category"]);
});
