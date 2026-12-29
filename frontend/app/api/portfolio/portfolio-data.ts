import { z } from "zod";
import { VIEWS } from "../../portfolio/definitions";
import type { EvidenceRef, Milestone, PortfolioResponse, Scope, WidgetGroup, WidgetMetric } from "../../portfolio/types";

const text = z.string().nullish();
const number = z.number().nullish();
const date = z.iso.date();
const evidence = { evidenceId: text };

const overview = z.object({
  context: z.object({
    view: z.enum(["ttl", "contract_manager"]),
    scopeBasis: z.string(),
    reportingDate: date,
    comparisonDays: z.union([z.literal(7), z.literal(30), z.literal(90)]),
    upcomingDays: z.literal(30),
    projectIds: z.array(z.string()),
    note: text,
  }),
  whatChanged: z.object({ since: date }),
  projects: z.array(z.object({
    projectId: z.string(), name: z.string(), status: text, sector: text, practice: text, projectUrl: text,
    country: z.object({ name: text, code: text, region: text }).nullish(),
    commitmentUsd: number, themes: z.array(z.object({ name: z.string() })), teamLeads: z.array(z.string()),
  })),
  disbursement: z.array(z.object({
    projectId: z.string(), plannedUsd: number, actualUsd: number, comparedOn: text,
    byFiscalYear: z.array(z.object({ endsOn: date, ...evidence })),
  })),
  activities: z.array(z.object({
    package_id: z.string(), project_id: z.string(), description: text, reference: text, method_code: text,
    category: text, status: text, plan_status: text, duration_days: number, first_notice_on: text, signed_on: text,
    owner: text, url: text, evidence_id: text,
  })),
  contracts: z.array(z.object({
    contract_id: z.string(), project_id: z.string(), package_id: text, description: text, is_individual: z.boolean().nullish(),
    implementation_status: text, owner: text, amount_usd: number, signed_on: text, planned_completion_on: text,
    planned_progress_percent: number, actual_progress_percent: number,
  })),
  milestones: z.array(z.object({
    milestoneId: z.string(), name: z.string(), packageId: z.string(), obligation: z.enum(["procurement", "contract"]),
    contractIds: z.array(z.string()), plannedOn: text, expectedOn: text, actualOn: text,
    daysLate: number, asOf: text, status: text, ...evidence,
  })),
  warnings: z.array(z.object({
    warningId: z.string(), title: z.string(), type: z.string(), riskDimension: z.string(), severity: z.string(),
    status: z.enum(["active", "resolved"]), projectId: text, packageId: text, contractId: text, milestoneId: text,
    reason: text, owner: text, raisedOn: text, reviewDueOn: text, resolvedOn: text, nextStep: text, intervention: text, ...evidence,
  })),
  dependencies: z.array(z.object({
    dependencyId: z.string(), upstreamMilestoneId: z.string(), downstreamMilestoneId: text, downstreamProjectId: text,
    nature: z.string(), relationship: z.enum(["inferred", "documented"]), potentialImpact: text, validation: text, ...evidence,
  })).nullable(),
  history: z.array(z.object({
    date, monitoredActivities: number, delayedActivities: number, delayedContracts: number,
    plannedDisbursementUsd: number, actualDisbursementUsd: number,
    coverage: z.object({ activitiesWithAPlanThatRecent: z.number(), activitiesInScope: z.number() }),
  })),
  evidence: z.array(z.object({ sourceId: z.string(), dataset: z.string(), retrievedOn: text })),
  documents: z.array(z.object({ evidenceId: z.string(), title: z.string(), type: text, publishedOn: text, url: text })),
  coverage: z.array(z.object({ item: z.string(), status: z.enum(["missing", "partial"]), reason: z.string() })),
});

const money = (amount: number | null | undefined) => amount == null ? null : { amount, currency: "USD", usdAmount: amount };
const cite = (sourceId: string | null | undefined, classification: EvidenceRef["classification"] = "Data"): EvidenceRef[] =>
  sourceId ? [{ sourceId, classification }] : [];

const metrics: { id: WidgetMetric; label: string }[] = [
  { id: "activity-count", label: "Procurement activities" },
  { id: "delayed-activities", label: "Delayed procurement activities" },
  { id: "upcoming-activities", label: "Upcoming procurement activities" },
  { id: "upcoming-milestones", label: "Upcoming procurement milestones" },
  { id: "average-duration", label: "Average procurement duration" },
  { id: "contract-value", label: "Contract value" },
  { id: "delayed-contracts", label: "Delayed contracts" },
  { id: "active-warnings", label: "Active warnings" },
  { id: "disbursement", label: "Disbursement" },
];
const groups: WidgetGroup[] = ["project", "country", "region", "sector", "method"];

export const portfolioFromApi = overview.transform((data): PortfolioResponse => {
  const { context: raw } = data;
  const role = VIEWS[raw.view];
  const selectedScope: Scope = raw.scopeBasis === "all accessible records" ? "all" : "assigned";
  const to = new Date(raw.reportingDate);
  to.setUTCDate(to.getUTCDate() + raw.upcomingDays);
  const disbursement = new Map(data.disbursement.map((row) => [row.projectId, row]));
  const datasetRefs = (dataset: string) => data.evidence
    .filter((source) => source.dataset === dataset)
    .flatMap((source) => cite(`${source.dataset}:${source.sourceId}`));
  const linkedMilestones = new Map<string, Map<string, string>>();
  const milestones = data.milestones.flatMap((step): Milestone[] => {
    const procurement = step.obligation === "procurement";
    const base: Milestone = {
      id: step.milestoneId, name: step.name, type: procurement ? "procurement" : "delivery",
      activityId: step.packageId, plannedDate: step.plannedOn, expectedDate: step.expectedOn, actualDate: step.actualOn,
      daysLate: step.daysLate, reportedOn: step.asOf, status: step.status, evidence: cite(step.evidenceId),
    };
    if (procurement || !step.contractIds.length) return [base];
    const ids = new Map(step.contractIds.map((id, index) => [id, index ? `${base.id}#${id}` : base.id]));
    linkedMilestones.set(base.id, ids);
    return Array.from(ids, ([contractId, id]) => ({ ...base, id, contractId }));
  });
  const membership = {
    projectIds: raw.projectIds,
    activityIds: data.activities.map(({ package_id }) => package_id),
    contractIds: data.contracts.map(({ contract_id }) => contract_id),
  };
  const scopeFor = (id: Scope, label: string) => ({
    id, label, ...(id === selectedScope ? membership : { projectIds: [], activityIds: [], contractIds: [] }),
  });
  const missingMetrics = data.coverage.filter(({ status }) => status === "missing").map(({ item }) => item);

  return {
    context: {
      view: raw.view, portfolio: role.label, defaultAssignment: "assigned", selectedScope,
      scopes: [scopeFor("assigned", role.assignment), scopeFor("all", "All accessible records")],
      reportingDate: raw.reportingDate, comparisonPeriod: raw.comparisonDays, comparisonStart: data.whatChanged.since,
      upcomingPeriod: { from: raw.reportingDate, to: to.toISOString().slice(0, 10), days: raw.upcomingDays },
      note: selectedScope === "assigned" && !raw.projectIds.length ? `No ${raw.view === "ttl" ? "projects" : "contracts"} are assigned. Select All accessible records to browse the portfolio.` : raw.note,
    },
    coverage: { status: data.coverage.length ? "partial" : "complete", limitations: data.coverage.map(({ reason }) => reason) },
    projects: data.projects.map((project) => {
      const payment = disbursement.get(project.projectId);
      const source = payment?.byFiscalYear.find(({ endsOn }) => endsOn === payment.comparedOn);
      return {
        id: project.projectId, name: project.name, status: project.status ?? "Not recorded", url: project.projectUrl,
        country: project.country?.name ?? project.country?.code, region: project.country?.region, sector: project.sector,
        practice: project.practice, themes: project.themes.map(({ name }) => name), leads: project.teamLeads,
        commitment: money(project.commitmentUsd), plannedDisbursement: money(payment?.plannedUsd),
        actualDisbursement: money(payment?.actualUsd), reportingDate: payment?.comparedOn,
        evidence: [...datasetRefs("project_profile"), ...cite(source?.evidenceId)],
      };
    }),
    activities: data.activities.map((row) => ({
      id: row.package_id, projectId: row.project_id, name: row.description?.trim() || row.reference || row.package_id,
      method: row.method_code, category: row.category, stage: row.status, status: row.plan_status ?? row.status,
      durationDays: row.duration_days, startDate: row.first_notice_on, endDate: row.signed_on, owner: row.owner,
      url: row.url, evidence: cite(row.evidence_id),
    })),
    contracts: data.contracts.map((row) => ({
      id: row.contract_id, projectId: row.project_id, activityId: row.package_id,
      name: (!row.is_individual && row.description?.trim()) || row.contract_id, status: row.implementation_status,
      owner: row.owner, value: money(row.amount_usd), startDate: row.signed_on, completionDate: row.planned_completion_on,
      plannedProgress: row.planned_progress_percent, actualProgress: row.actual_progress_percent,
      evidence: datasetRefs("contract_view"),
    })),
    milestones,
    warnings: data.warnings.map((row) => ({
      id: row.warningId, title: row.title, type: row.type, dimension: row.riskDimension, severity: row.severity,
      status: row.status, projectId: row.projectId, activityId: row.packageId, contractId: row.contractId,
      milestoneId: linkedMilestones.get(row.milestoneId ?? "")?.get(row.contractId ?? "") ?? row.milestoneId,
      reason: row.reason, owner: row.owner, raisedDate: row.raisedOn, dueDate: row.reviewDueOn, resolutionDate: row.resolvedOn,
      nextStep: row.nextStep, interventionStatus: row.intervention, evidence: cite(row.evidenceId),
    })),
    amendments: [],
    dependencies: (data.dependencies ?? []).map((row) => ({
      id: row.dependencyId, upstream: { entity: "milestones", id: row.upstreamMilestoneId },
      downstream: row.downstreamMilestoneId ? { entity: "milestones", id: row.downstreamMilestoneId }
        : row.downstreamProjectId ? { entity: "projects", id: row.downstreamProjectId } : null,
      nature: row.nature, impact: row.potentialImpact, relationship: row.relationship, validationStatus: row.validation,
      evidence: cite(row.evidenceId, row.relationship === "inferred" ? "Model" : "Data"),
    })),
    history: data.history.map((row) => ({
      date: row.date, monitoredActivities: row.monitoredActivities, delayedActivities: row.delayedActivities,
      delayedContracts: row.delayedContracts, plannedDisbursement: row.plannedDisbursementUsd,
      actualDisbursement: row.actualDisbursementUsd, disbursementCurrency: "USD",
      coverage: {
        status: row.coverage.activitiesWithAPlanThatRecent < row.coverage.activitiesInScope ? "partial" : "complete",
        limitations: [`${row.coverage.activitiesWithAPlanThatRecent} of ${row.coverage.activitiesInScope} activities have a plan that covers this date.`],
        evidence: [...datasetRefs("plan_activity"), ...datasetRefs("loan_balance")],
      },
    })),
    evidenceSources: [
      ...data.documents.map((row) => ({ id: row.evidenceId, name: row.title, reference: row.type ?? undefined, url: row.url, asOf: row.publishedOn })),
      ...data.evidence.map((row) => ({ id: `${row.dataset}:${row.sourceId}`, name: row.dataset.replaceAll("_", " "), reference: row.sourceId, asOf: row.retrievedOn })),
    ],
    personalWidgets: {
      indicators: metrics.map((metric) => ({ ...metric, groups })),
      preferences: null,
    },
    missingMetrics,
  };
});
