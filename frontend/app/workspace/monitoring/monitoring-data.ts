type PackageCounts = { active: number; finished: number; replaced: number; stale: number };

export type CatalogProject = {
  projectId: string;
  name: string;
  closingDate: string | null;
  packages: PackageCounts;
  country: { code: string; name: string; region: string };
  commitmentUsd: number | null;
  approvedOn: string | null;
  lendingInstrument: string | null;
  status: string;
  tracked: boolean;
};

export type ProjectCatalogData = { projects: CatalogProject[]; total: number; limit: number; offset: number };

function isPackageCounts(counts: PackageCounts | undefined) {
  return counts != null && (["active", "finished", "stale", "replaced"] as const)
    .every((key) => Number.isSafeInteger(counts[key]) && counts[key] >= 0);
}

export function isCatalogProject(value: unknown): value is CatalogProject {
  if (!value || typeof value !== "object") return false;
  const project = value as Partial<CatalogProject>;
  const { country, packages } = project;
  return typeof project.projectId === "string" && /^P\d{6}$/.test(project.projectId)
    && typeof project.name === "string" && !!project.name.trim()
    && typeof country?.code === "string" && typeof country.name === "string" && typeof country.region === "string"
    && (project.commitmentUsd === null || Number.isFinite(project.commitmentUsd))
    && (project.approvedOn === null || typeof project.approvedOn === "string")
    && (project.closingDate === null || typeof project.closingDate === "string")
    && (project.lendingInstrument === null || typeof project.lendingInstrument === "string")
    && typeof project.status === "string" && typeof project.tracked === "boolean"
    && isPackageCounts(packages);
}

export type ProjectDocument = {
  docId: string;
  type: string | null;
  title: string | null;
  date: string | null;
  pdfUrl: string | null;
  textUrl: string | null;
};

export function isProjectDocument(value: unknown): value is ProjectDocument {
  if (!value || typeof value !== "object") return false;
  const document = value as Partial<ProjectDocument>;
  return typeof document.docId === "string"
    && [document.type, document.title, document.date, document.pdfUrl, document.textUrl]
      .every((field) => field === null || typeof field === "string");
}

export type ProjectRecord = Omit<CatalogProject, "packages"> & {
  documents: ProjectDocument[];
  procurement: { packages: PackageCounts; bidding: number };
  isr: unknown;
  packageList: PackageSummary[];
};

export function isProjectRecord(value: ProjectRecord | undefined, projectId: string) {
  return value?.projectId === projectId
    && typeof value.status === "string"
    && (value.closingDate === null || typeof value.closingDate === "string")
    && isPackageCounts(value.procurement?.packages)
    && Number.isSafeInteger(value.procurement.bidding)
    && Array.isArray(value.packageList)
    && value.packageList.every((item) => item?.projectId === projectId
      && typeof item.packageId === "string" && item.packageId.startsWith(projectId + "/")
      && [item.description, item.procGroup, item.methodCode, item.status, item.phase, item.tenderStart]
        .every((field) => field === null || typeof field === "string")
      && (item.ageDays === null || Number.isSafeInteger(item.ageDays)));
}

type ForecastStage = {
  stage: string;
  start: string | null;
  end: string | null;
  status: string;
  durationDays?: number;
  basis?: string;
};

type Forecast = {
  asOf: string | null;
  stages: ForecastStage[];
  warnings: unknown[];
  caveats: unknown[];
  contractEnd?: string | null;
};

export type PackageSummary = {
  packageId: string;
  projectId: string;
  description: string | null;
  procGroup: string | null;
  methodCode: string | null;
  status: string | null;
  phase: string | null;
  reason: string | null;
  ageDays: number | null;
  tenderStart: string | null;
  awardDate: string | null;
  lastNotice: string | null;
  contractEnd: string | null;
  forecast: Forecast | null;
  warnings: unknown[];
};

export type ComparablePackage = {
  packageId: string;
  projectId: string;
  projectName: string | null;
  countryCode: string | null;
  description: string | null;
  method: string | null;
  tenderToAwardDays: number | null;
  valueUsd: number | null;
  rebid: boolean | null;
  reasons: string[];
  reason: string | null;
};

export type PackageRecord = PackageSummary & {
  comparables: ComparablePackage[];
  projectName: string | null;
  closingDate: string | null;
  notices: { noticeId: string; type: string; date: string | null; version: number | null; awardDate?: string | null }[];
  isr: unknown;
  /** The contract value, or the plan's estimate while there is no contract. */
  valueUsd?: number | null;
};

export const lifecycle = {
  planning: { label: "Planning", action: "Review plan", guidance: "Check the approach, schedule, cost estimate, risks, and missing information." },
  preparation: { label: "Tender preparation", action: "Review documents", guidance: "Check specifications, evaluation criteria, document readiness, and review requirements." },
  bidding: { label: "Tendering", action: "Check tender progress", guidance: "Check deadlines, amendments, complaints, and delays." },
  evaluation: { label: "Evaluation", action: "Review evaluation", guidance: "Check the evaluation report and recommendation where review is required." },
  award: { label: "Award", action: "Check award status", guidance: "Check the award record, contract signature, and unresolved issues." },
  contract: { label: "Contract implementation", action: "Monitor delivery", guidance: "Check milestones, performance, changes, and delays." },
  completion: { label: "Completion", action: "Review completion", guidance: "Check evidence of acceptance, outstanding obligations, outcomes, and lessons." },
};

type Stage = keyof typeof lifecycle;

const phaseStages = new Map<string, Stage>([
  ["plan", "planning"], ["planning", "planning"],
  ["preparation", "preparation"], ["tender preparation", "preparation"], ["document preparation", "preparation"],
  ["bidding", "bidding"], ["tender", "bidding"], ["tendering", "bidding"], ["solicitation", "bidding"],
  ["evaluation", "evaluation"], ["bid evaluation", "evaluation"],
  ["award", "award"], ["awarded", "award"], ["contract award", "award"],
  ["contract", "contract"], ["implementation", "contract"], ["contract implementation", "contract"],
  ["completion", "completion"], ["completed", "completion"], ["closed", "completion"],
]);

export function stageFor(phase: string | null) {
  return phaseStages.get(phase?.toLowerCase().trim().replace(/[_-]+/g, " ") ?? "");
}

export function packageStage({ status, phase }: Pick<PackageSummary, "status" | "phase">) {
  if (status === "replaced" || status === "cancelled" || status === "canceled") return undefined;
  return stageFor(phase) ?? (status === "finished" && !phase ? "completion" : undefined);
}

export const countryNames = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const usdFormat = new Intl.NumberFormat("en", {
  style: "currency", currency: "USD", currencyDisplay: "code", maximumFractionDigits: 2, minimumFractionDigits: 0,
});

export function formatUsd(value: number | null) {
  return value == null ? "Not reported" : usdFormat.format(value);
}

export function countryName(code: string | null) {
  return code && /^[A-Z]{2}$/.test(code) ? countryNames.of(code) ?? code : code;
}

export function sourceUrl(value: unknown) {
  if (typeof value !== "string" || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "Not reported";
  const date = new Date(value.slice(0, 10));
  return Number.isNaN(date.getTime()) ? value : dateFormat.format(date);
}

export function monitoringPackageDetails(record: PackageSummary) {
  return {
    id: record.packageId,
    name: record.description?.trim() || record.packageId,
    category: record.procGroup ? procurementGroup(record.procGroup) : "",
    method: record.methodCode ? procurementMethod(record.methodCode) : "",
    tenderDate: record.tenderStart ?? "",
  };
}

export function stageLabel(record: PackageSummary) {
  const stage = packageStage(record);
  if (stage) return lifecycle[stage].label;
  if (record.status === "replaced") return "Replaced";
  if (record.status === "cancelled" || record.status === "canceled") return "Canceled";
  return "Stage not reported";
}

/** How long a tender took, or how long it has been open. */
export function tenderAge({ ageDays, awardDate }: Pick<PackageSummary, "ageDays" | "awardDate">) {
  if (ageDays == null) return "Not reported";
  return `${ageDays} ${ageDays === 1 ? "day" : "days"} ${awardDate ? "from notice to contract" : "since the notice"}`;
}

export function projectMatches(record: CatalogProject, query: string) {
  const { code, name, region } = record.country;
  const text = [record.name, record.projectId, code, name, countryName(code), region].join(" ").toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

export function procurementGroup(code: string | null) {
  const groups: Record<string, string> = { GO: "Goods", CW: "Works", WK: "Works", CS: "Consulting services", NC: "Non-consulting services", NCS: "Non-consulting services" };
  return code ? groups[code] ?? code : "Not reported";
}

export function procurementMethod(code: string | null) {
  const methods: Record<string, string> = { RFQ: "Request for quotations", RFB: "Request for bids", RFP: "Request for proposals", QCBS: "Quality and cost-based selection", CQS: "Consultant qualifications selection", CDS: "Direct selection", DS: "Direct selection", DIR: "Direct selection", INDV: "Individual consultant selection", LCS: "Least-cost selection", QBS: "Quality-based selection", FBS: "Fixed-budget selection" };
  return code ? methods[code] ?? code : "Not reported";
}
