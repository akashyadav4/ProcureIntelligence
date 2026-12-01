import { formatDate } from "../../workspace/monitoring/monitoring-data";
import type { PackageActions, PackageComparablesData, PackageTimeline } from "../../workspace/packages/package-review-data";
import type { PackageEvidence } from "../../workspace/packages/package-risks-and-lessons";

const packageId = "roads";
const reviewDate = "2027-02-24";
const sampleProcurementPlan = "Sample procurement plan, road rehabilitation row";

// shortcut: These fixtures cover one package until the timeline and actions services are available.
export function sampleRoads(tenderDate: string | null) {
  const timeline: PackageTimeline = {
    packageId,
    milestones: [
      { label: "Complete the document review", plannedDate: reviewDate },
      { label: "Publish the tender", plannedDate: tenderDate },
      { label: "Close submissions", plannedDate: null },
      { label: "Complete evaluation", plannedDate: null },
      { label: "Award the contract", plannedDate: null },
    ],
  };
  const sources: PackageActions["sources"] = [
    { id: "plan", url: null, location: sampleProcurementPlan, evidence: "The estimated amount is blank." },
    { id: "schedule", url: null, location: "Sample document review schedule", evidence: `The review is due on ${formatDate(reviewDate)}.` },
    { id: "tender", url: null, location: sampleProcurementPlan, evidence: tenderDate
      ? `Tender publication is planned for ${formatDate(tenderDate)}.` : "The plan gives no tender publication date." },
    { id: "work-plan", url: null, location: "Sample work plan, site access", evidence: "The northern section is listed first and has no confirmed handover date." },
    { id: "documents-lesson", url: null, location: "Sample regional roads completion report, tender preparation", evidence: "The project reissued the tender after bidders found differences between the drawings and the list of quantities." },
    { id: "access-lesson", url: null, location: "Sample district roads completion report, start of works", evidence: "The contractor started six weeks late because the first site was unavailable." },
  ];
  const findings: PackageActions["findings"] = [
    {
      id: "document-review",
      risk: "The tender may go out before the drawings and quantities are checked.",
      lesson: "Check that drawings and quantities agree before publishing a road tender.",
      similarity: "Both packages use drawings and a list of quantities to describe road works.",
      applicability: !tenderDate ? "insufficient_evidence" : tenderDate <= reviewDate ? "applies" : "does_not_apply",
      reason: tenderDate ? `Tender publication is planned for ${formatDate(tenderDate)}. The document review is due on ${formatDate(reviewDate)}.` : "The plan gives no tender publication date.",
      past_source_ids: ["documents-lesson"],
      package_source_ids: ["tender", "schedule"],
    },
    {
      id: "site-access",
      risk: "The contractor may be unable to start on the northern road section.",
      lesson: "Confirm access to the first site before agreeing to the start of works.",
      similarity: "Both packages plan road works in sections. The contractor needs access to the first section to start as planned.",
      applicability: "applies",
      reason: "Work starts on the northern section. The work plan gives no confirmed handover date for that section.",
      past_source_ids: ["access-lesson"],
      package_source_ids: ["work-plan"],
    },
  ];
  const suggestedActions: PackageActions["actions"] = [
    {
      finding_id: "document-review",
      title: "Finish the document review before tender",
      instruction: "Ask the technical lead to check that the drawings and quantities agree. Move the tender date if the review needs more time.",
    },
    {
      finding_id: "site-access",
      title: "Confirm access to the first work site",
      instruction: "Ask the project engineer for a handover date for the northern section. If access will be late, check whether work can start on another section.",
    },
  ];
  const actions: PackageActions = {
    package_id: packageId, project_id: "sample-rural-roads",
    missing_fields: [{ field: "estimated_amount", reason: "The sample procurement plan gives no cost estimate for this package.", source_ids: ["plan"] }],
    unavailable_fields: [], findings, sources,
    actions: suggestedActions.filter((action) => findings.some((finding) => finding.id === action.finding_id && finding.applicability === "applies")),
  };
  const evidence: PackageEvidence = {
    packageId, caveats: [],
    risks: findings.filter(({ applicability }) => applicability === "applies").map((finding) => ({
      id: finding.id, label: finding.risk, level: "Review", stage: "planning", basis: "Sample plan review",
      detail: finding.reason, cited: true,
      sources: sources.filter(({ id }) => finding.package_source_ids.includes(id)).map((source) => ({
        kind: "document", ref: source.id, label: source.location, detail: source.evidence, url: source.url,
      })),
    })),
    lessons: findings.map((finding) => {
      const source = sources.find(({ id }) => id === finding.past_source_ids[0]);
      return {
        text: finding.lesson, stage: "planning", why: [finding.similarity],
        citation: {
          id: finding.id, docType: "Sample completion report", title: finding.lesson, section: source?.location ?? null,
          quote: source?.evidence, url: null, projectId: null, projectName: null, countryCode: null,
        },
      };
    }),
  };
  const comparables: PackageComparablesData = {
    packageId,
    comparables: [
      { packageId: "sample-regional-roads", projectId: "sample-01", description: "Regional roads improvement", rebid: true, reasons: [findings[0].similarity] },
      { packageId: "sample-district-roads", projectId: "sample-02", description: "District roads renewal", rebid: null, reasons: [findings[1].similarity] },
    ].map((record) => ({ ...record, projectName: null, countryCode: null, method: "Request for bids", tenderToAwardDays: null, valueUsd: null, reason: null })),
  };
  return { timeline, actions, evidence, comparables };
}
