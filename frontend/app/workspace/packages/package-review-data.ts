import { z } from "zod";
import type { ComparablePackage } from "../monitoring/monitoring-data";

export const packageActionsSchema = z.object({
  package_id: z.string(),
  project_id: z.string(),
  missing_fields: z.array(z.object({ field: z.string(), reason: z.string(), source_ids: z.array(z.string()) })),
  unavailable_fields: z.array(z.object({ field: z.string(), reason: z.string(), source_ids: z.array(z.string()).optional() })),
  findings: z.array(z.object({
    id: z.string(), risk: z.string(), lesson: z.string(), similarity: z.string(),
    applicability: z.enum(["applies", "does_not_apply", "insufficient_evidence"]), reason: z.string(),
    past_source_ids: z.array(z.string()), package_source_ids: z.array(z.string()),
  })),
  actions: z.array(z.object({ finding_id: z.string(), title: z.string(), instruction: z.string() })),
  sources: z.array(z.object({ id: z.string(), url: z.string().nullable(), location: z.string(), evidence: z.string() })),
});

export type PackageActions = z.infer<typeof packageActionsSchema>;
export type PackageFinding = PackageActions["findings"][number];

export function groupPackageActions(review: PackageActions) {
  const findings = new Map(review.findings.map((finding) => [finding.id, finding]));
  return {
    actions: review.actions.filter((action) => findings.get(action.finding_id)?.applicability === "applies"),
    toVerify: review.findings.filter((finding) => finding.applicability === "insufficient_evidence"),
  };
}

export type PackageReviewSummary = { missingFields: string[]; actionCount: number; verifyCount: number };

export function readPackageActions(packageId: string, data: unknown) {
  const { data: review } = packageActionsSchema.safeParse(data);
  if (!review || review.package_id !== packageId) return undefined;
  const { actions, toVerify } = groupPackageActions(review);
  return {
    review, actions, toVerify,
    summary: {
      missingFields: review.missing_fields.map(({ field }) => planFieldLabel(field)),
      actionCount: actions.length,
      verifyCount: toVerify.length,
    } satisfies PackageReviewSummary,
  };
}

// shortcut: Check the fields saved in the draft until the public plan review is available.
export function draftMissingFields(details: { category: string; method: string; tenderDate: string }) {
  return [
    !details.category?.trim() && "Category",
    !details.method?.trim() && "Procurement method",
    !details.tenderDate && "Planned tender date",
  ].filter((field): field is string => !!field);
}

export function packageNextStepCounts(missingFields: string[], summary?: PackageReviewSummary) {
  const gaps = [...new Set([...missingFields, ...(summary?.missingFields ?? [])])];
  return {
    gaps,
    attentionCount: gaps.length + (summary?.actionCount ?? 0),
    verifyCount: summary?.verifyCount ?? 0,
  };
}

export const packageTimelineSchema = z.object({
  packageId: z.string(),
  milestones: z.array(z.object({ label: z.string(), plannedDate: z.iso.date().nullable() })),
});

export type PackageTimeline = z.infer<typeof packageTimelineSchema>;
export type PackageComparablesData = { packageId: string; comparables: ComparablePackage[] };

const fieldLabels: Readonly<Record<string, string>> = {
  activity_reference: "Activity reference",
  description: "Package description",
  category: "Category",
  procurement_method: "Procurement method",
  review_type: "Review type",
  estimated_amount: "Estimated amount",
  planned_notice_or_invitation_date: "Planned tender date",
  planned_signing_date: "Planned signing date",
};

export function planFieldLabel(field: string) {
  return Object.hasOwn(fieldLabels, field) ? fieldLabels[field] : field.replaceAll("_", " ");
}
