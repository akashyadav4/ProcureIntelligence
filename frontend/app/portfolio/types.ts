export type View = "ttl" | "contract_manager"
export type Period = 7 | 30 | 90
export type Scope = "assigned" | "all"
export type Entity = "projects" | "activities" | "contracts"
export type FilterKey = "region" | "country" | "sector" | "practice" | "theme" | "lead" | "method" | "stage" | "severity"
export type Filters = Partial<Record<FilterKey, string>>

export interface PortfolioRequest {
  view: View
  scope: Scope
  period: Period
  filters: Filters
}

export interface PortfolioScope {
  id: Scope
  label: string
  projectIds: string[]
  activityIds: string[]
  contractIds: string[]
}

export interface PortfolioContext {
  view: View
  portfolio: string
  defaultAssignment: Scope
  selectedScope: Scope
  scopes: PortfolioScope[]
  reportingDate: string | null
  comparisonPeriod: Period
  comparisonStart?: string
  note?: string | null
  upcomingPeriod: { from: string | null; to: string | null; days: 30 }
  filterOptions?: Partial<Record<FilterKey, string[]>>
}

export interface EvidenceRef {
  sourceId: string
  classification: "Data" | "Model" | "AI" | "Missing"
  field?: string
}

export interface EvidenceSource {
  id: string
  name: string
  reference?: string
  url?: string | null
  asOf?: string | null
  freshness?: "current" | "stale" | "unknown"
}

export interface Coverage {
  status: "complete" | "partial" | "missing" | "stale" | "conflicting"
  limitations: string[]
  evidence?: EvidenceRef[]
}

export interface Money {
  amount: number
  currency: string
  usdAmount?: number | null
}

interface RecordBase {
  id: string
  name: string
  url?: string | null
  evidence?: EvidenceRef[]
}

export interface Project extends RecordBase {
  status: string
  country?: string | null
  region?: string | null
  sector?: string | null
  theme?: string | null
  themes?: string[]
  practice?: string | null
  lead?: string | null
  leads?: string[]
  commitment?: Money | null
  plannedDisbursement?: Money | null
  actualDisbursement?: Money | null
  reportingDate?: string | null
}

export interface Activity extends RecordBase {
  projectId: string
  method?: string | null
  category?: string | null
  stage?: string | null
  status?: string | null
  durationDays?: number | null
  startDate?: string | null
  endDate?: string | null
  owner?: string | null
}

export interface Contract extends RecordBase {
  activityId?: string | null
  projectId?: string | null
  status?: string | null
  owner?: string | null
  value?: Money | null
  startDate?: string | null
  completionDate?: string | null
  plannedProgress?: number | null
  actualProgress?: number | null
  progressReportingDate?: string | null
}

export interface Milestone extends RecordBase {
  type: "procurement" | "delivery" | "obligation"
  activityId?: string | null
  contractId?: string | null
  plannedDate?: string | null
  expectedDate?: string | null
  actualDate?: string | null
  daysLate?: number | null
  reportedOn?: string | null
  status?: string | null
}

export interface Warning {
  id: string
  title: string
  type: string
  dimension: string
  severity: string
  status: "active" | "resolved"
  projectId?: string | null
  activityId?: string | null
  contractId?: string | null
  milestoneId?: string | null
  amendmentId?: string | null
  reason?: string | null
  factors?: string[]
  owner?: string | null
  raisedDate?: string | null
  dueDate?: string | null
  resolutionDate?: string | null
  outcome?: string | null
  nextStep?: string | null
  interventionStatus?: string | null
  evidence?: EvidenceRef[]
  url?: string | null
}

export interface Amendment {
  id: string
  contractId: string
  date?: string | null
  status?: string | null
  type: "schedule" | "cost" | "scope" | "other"
  originalValue?: Money | null
  revisedValue?: Money | null
  originalDate?: string | null
  revisedDate?: string | null
  reason?: string | null
  warningIds?: string[]
  evidence?: EvidenceRef[]
}

export interface EntityRef {
  entity: Entity | "milestones"
  id: string
}

export interface Dependency {
  id: string
  upstream: EntityRef
  downstream?: EntityRef | null
  nature: string
  impact?: string | null
  relationship: "documented" | "inferred"
  validationStatus?: string | null
  evidence?: EvidenceRef[]
}

export interface HistoryPoint {
  date: string
  monitoredActivities?: number | null
  delayedActivities?: number | null
  delayedContracts?: number | null
  plannedDisbursement?: number | null
  actualDisbursement?: number | null
  disbursementCurrency?: string | null
  coverage: Coverage
}

export type WidgetMetric = "activity-count" | "delayed-activities" | "average-duration" | "upcoming-activities" | "upcoming-milestones" | "contract-value" | "delayed-contracts" | "active-warnings" | "disbursement"
export type WidgetGroup = "country" | "region" | "sector" | "practice" | "project" | "method"

export interface WidgetIndicator {
  id: WidgetMetric
  label: string
  groups: WidgetGroup[]
  evidence?: EvidenceRef[]
}

export interface Widget {
  id: string
  title: string
  indicator: WidgetMetric
  group: WidgetGroup | null
  visualization: "bar" | "table" | "kpi"
  order: number
  size: "half" | "wide"
  scope: "follow" | { id: Scope; label: string }
}

export interface PortfolioResponse {
  context: PortfolioContext
  coverage: Coverage
  projects: Project[]
  activities: Activity[]
  contracts: Contract[]
  milestones: Milestone[]
  warnings: Warning[]
  amendments: Amendment[]
  dependencies: Dependency[]
  history: HistoryPoint[]
  evidenceSources: EvidenceSource[]
  personalWidgets: { indicators: WidgetIndicator[]; preferences: Widget[] | null }
  missingMetrics?: string[]
}

export interface BreakdownSelection {
  tab: "projects" | "signals" | "trends"
  entity?: Entity | "countries" | "regions"
  selection?: string
  dimension?: string
  recordFilter?: { key: "stage" | "region" | "country"; value: string }
}

export type Detail =
  | { kind: "coverage" | "dependencies" | "map" | "risk-dimensions" | "risk-hub" | "trend-evidence" }
  | { kind: "warning" | "widget" | "widget-evidence"; id: string }
  | { kind: "upcoming"; id?: string }
  | { kind: "record"; entity: Entity; id: string }
