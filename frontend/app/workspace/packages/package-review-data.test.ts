import assert from "node:assert/strict";
import { test } from "node:test";
import { sampleRoads } from "../../api/monitoring/sample-roads";
import { draftMissingFields, groupPackageActions, packageNextStepCounts, readPackageActions } from "./package-review-data";

test("keeps uncertain and rejected matches out of applicable actions", () => {
  const { actions: review } = sampleRoads(null);
  review.findings.push({ ...review.findings[0], id: "rejected", applicability: "does_not_apply" });
  review.actions.push({ finding_id: "rejected", title: "Rejected action", instruction: "Do this." });
  review.actions.push({ finding_id: "unknown", title: "Unknown action", instruction: "Do this." });
  const grouped = groupPackageActions(review);
  assert.deepEqual(grouped.actions.map(({ finding_id }) => finding_id), ["site-access"]);
  assert.deepEqual(grouped.toVerify.map(({ id }) => id), ["document-review"]);
});

test("uses the same counts for draft gaps, applicable actions, and lessons to verify", () => {
  const { actions } = sampleRoads(null);
  actions.missing_fields.push({ field: "planned_notice_or_invitation_date", reason: "Missing date", source_ids: [] });
  const checked = readPackageActions("roads", actions);
  assert.ok(checked);
  const missing = draftMissingFields({ category: "Works", method: " ", tenderDate: "" });
  assert.deepEqual(packageNextStepCounts(missing, checked.summary), {
    gaps: ["Procurement method", "Planned tender date", "Estimated amount"], attentionCount: 4, verifyCount: 1,
  });
  assert.equal(readPackageActions("another-package", actions), undefined);
});
