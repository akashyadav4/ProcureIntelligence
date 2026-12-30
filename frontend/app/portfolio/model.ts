import { DEFAULT_WIDGETS, PROJECT_FILTERS } from "./definitions"
import type { Entity, EntityRef, FilterKey, Milestone, PortfolioRequest, PortfolioResponse, Project, Warning } from "./types"

const DAY_MS = 86_400_000

function dateOnly(value: string | null | undefined) {
  return value?.slice(0, 10)
}

function previousDays(value: string, days: number) {
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time - days * DAY_MS).toISOString().slice(0, 10) : undefined
}

function indexById<T extends { id: string }>(records: T[]) {
  return new Map(records.map((record) => [record.id, record]))
}

function inScope<T extends { id: string }>(records: T[], ids: string[] = []) {
  const allowed = new Set(ids)
  return records.filter((record) => allowed.has(record.id))
}

function notCompleted(milestone: Milestone) {
  const status = milestone.status?.toLowerCase()
  return !milestone.actualDate && !["done", "completed", "cancelled", "canceled"].includes(status ?? "")
}

function matches(value: string | null | undefined, filter: string | undefined) {
  return !filter || value?.toLowerCase() === filter.toLowerCase()
}

function distinct(values: (string | null | undefined)[]) {
  return [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b))
}

export function getPortfolioModel(response: PortfolioResponse, request: PortfolioRequest) {
  const context = response.context
  const { view, scope, period, filters } = request
  const membership = context.scopes.find((item) => item.id === scope)
  const allSignals = scope === "all" && Boolean(membership) && !Object.values(filters).some(Boolean)
  const scopeProjects = inScope(response.projects, membership?.projectIds)
  const scopeActivities = inScope(response.activities, membership?.activityIds)
  const scopeContracts = inScope(response.contracts, membership?.contractIds)
  const scopedProjectIndex = indexById(scopeProjects)
  const scopedActivityIndex = indexById(scopeActivities)
  const scopedContractIndex = indexById(scopeContracts)

  const contractProject = (id: string) => {
    const contract = scopedContractIndex.get(id)
    return contract?.projectId ?? scopedActivityIndex.get(contract?.activityId ?? "")?.projectId
  }

  function projectFor(entity: Entity, id: string): Project | undefined {
    const projectId = entity === "projects" ? id
      : entity === "activities" ? scopedActivityIndex.get(id)?.projectId
        : contractProject(id)
    return scopedProjectIndex.get(projectId ?? "")
  }

  const scopeMilestones = response.milestones.filter((milestone) =>
    milestone.type === "procurement"
      ? scopedActivityIndex.has(milestone.activityId ?? "")
      : scopedContractIndex.has(milestone.contractId ?? "") || (view === "ttl" && scopedActivityIndex.has(milestone.activityId ?? "")),
  )
  const scopeAmendments = response.amendments.filter((amendment) => scopedContractIndex.has(amendment.contractId))
  const scopedMilestoneIndex = indexById(scopeMilestones)
  const scopedAmendmentIndex = indexById(scopeAmendments)
  const amendmentByWarning = new Map(
    scopeAmendments.flatMap((amendment) => (amendment.warningIds ?? []).map((id) => [id, amendment] as const)),
  )

  function warningRefs(warning: Warning) {
    const milestone = scopedMilestoneIndex.get(warning.milestoneId ?? "")
    const amendment = scopedAmendmentIndex.get(warning.amendmentId ?? "") ?? amendmentByWarning.get(warning.id)
    const contract = warning.contractId ?? milestone?.contractId ?? amendment?.contractId
    const activity = warning.activityId ?? milestone?.activityId ?? scopedContractIndex.get(contract ?? "")?.activityId
    const project = warning.projectId ?? scopedActivityIndex.get(activity ?? "")?.projectId ?? contractProject(contract ?? "")
    return { project, activity, contract, amendment: amendment?.id }
  }

  function warningEntity(warning: Warning) {
    const refs = warningRefs(warning)
    return view === "ttl" ? refs.activity ?? refs.project : refs.contract ?? refs.activity ?? refs.project
  }

  function warningInScope(warning: Warning) {
    const { project, activity, contract } = warningRefs(warning)
    if (warning.milestoneId && !scopedMilestoneIndex.has(warning.milestoneId)) return false
    if (warning.amendmentId && !scopedAmendmentIndex.has(warning.amendmentId)) return false
    if (contract && !scopedContractIndex.has(contract)) return false
    if (activity && !scopedActivityIndex.has(activity) && !contract) return false
    if (project && !scopedProjectIndex.has(project) && !contract && !activity) return false
    return view === "contract_manager" ? Boolean(contract) : Boolean(project || activity || contract)
  }

  const scopeWarnings = allSignals ? response.warnings : response.warnings.filter(warningInScope)
  const severityRefs = scopeWarnings
    .filter((warning) => warning.status === "active" && matches(warning.severity, filters.severity))
    .map(warningRefs)
  const severityProjects = new Set(severityRefs.map((refs) => refs.project))
  const severityActivities = new Set(severityRefs.map((refs) => refs.activity))
  const severityContracts = new Set(severityRefs.map((refs) => refs.contract))

  function projectMatches(project: Project | undefined) {
    return PROJECT_FILTERS.every((key) => {
      const selected = filters[key]
      if (!selected) return true
      if (key === "theme" && project?.themes) return project.themes.some((theme) => matches(theme, selected))
      if (key === "lead" && project?.leads) return project.leads.some((lead) => matches(lead, selected))
      return matches(project?.[key], selected)
    })
  }

  const projectsMatchingFields = scopeProjects.filter(projectMatches)
  const activitiesMatchingFields = scopeActivities.filter((activity) =>
    projectMatches(projectFor("activities", activity.id)) && matches(activity.method, filters.method) && matches(activity.stage, filters.stage),
  )
  const matchingActivityIds = new Set(activitiesMatchingFields.map((activity) => activity.id))
  const filterByActivity = Boolean(filters.method || filters.stage)

  const contracts = scopeContracts.filter((contract) =>
    projectMatches(projectFor("contracts", contract.id))
    && (!filterByActivity || matchingActivityIds.has(contract.activityId ?? ""))
    && (!filters.severity || severityContracts.has(contract.id) || (view === "ttl" && severityActivities.has(contract.activityId ?? undefined))),
  )
  const contractActivityIds = new Set(contracts.map((contract) => contract.activityId))
  const activities = activitiesMatchingFields.filter((activity) =>
    !filters.severity || (view === "ttl" ? severityActivities.has(activity.id) : contractActivityIds.has(activity.id)),
  )
  const visibleParents = new Set([
    ...activities.map((activity) => activity.projectId),
    ...contracts.map((contract) => contractProject(contract.id)),
  ])
  const projects = projectsMatchingFields.filter((project) =>
    (!filterByActivity || visibleParents.has(project.id))
    && (!filters.severity || (view === "ttl" ? severityProjects.has(project.id) : visibleParents.has(project.id))),
  )

  const projectById = indexById(projects)
  const activityById = indexById(activities)
  const contractById = indexById(contracts)
  const milestones = scopeMilestones.filter((milestone) =>
    milestone.type === "procurement"
      ? activityById.has(milestone.activityId ?? "")
      : contractById.has(milestone.contractId ?? "") || (view === "ttl" && activityById.has(milestone.activityId ?? "")),
  )
  const milestoneById = indexById(milestones)
  const amendments = scopeAmendments.filter((amendment) => contractById.has(amendment.contractId))
  const warnings = allSignals ? scopeWarnings : scopeWarnings.filter((warning) => {
    if (!matches(warning.severity, filters.severity)) return false
    const { project, activity, contract } = warningRefs(warning)
    if (contract) return contractById.has(contract)
    if (activity) return activityById.has(activity)
    return Boolean(project && !filterByActivity && projectById.has(project))
  })

  const activeWarnings = warnings.filter((warning) => warning.status === "active")
  const warnedActivityIds = new Set(activeWarnings.map((warning) => warningRefs(warning).activity))
  function milestoneWarning(milestone: Milestone) {
    return activeWarnings.some((warning) => {
      if (warning.milestoneId) return warning.milestoneId === milestone.id
      const { activity, contract } = warningRefs(warning)
      return milestone.type === "procurement"
        ? Boolean((warning.activityId || !contract) && activity && activity === milestone.activityId)
        : Boolean(contract && contract === milestone.contractId)
    })
  }

  const asOf = dateOnly(context.reportingDate)
  const from = dateOnly(context.upcomingPeriod.from)
  const to = dateOnly(context.upcomingPeriod.to)
  const unfinished = milestones.filter(notCompleted)
  const overdueMilestones = asOf ? unfinished.filter((milestone) => {
    const date = dateOnly(milestone.plannedDate)
    return date && date < asOf && (!milestone.status || milestone.status === "overdue")
  }) : []
  const upcomingMilestones = from && to ? unfinished.filter((milestone) => {
    const date = dateOnly(milestone.plannedDate)
    return date && date >= from && date <= to && (!milestone.status || milestone.status === "upcoming")
  }) : []

  const comparisonStart = asOf
    ? (period === context.comparisonPeriod && context.comparisonStart) || previousDays(asOf, period)
    : undefined
  function inComparison(date: string | null | undefined) {
    const value = dateOnly(date)
    return Boolean(value && comparisonStart && asOf && value >= comparisonStart && value <= asOf)
  }
  const newWarnings = activeWarnings.filter((warning) => inComparison(warning.raisedDate))
  const resolvedWarnings = warnings.filter((warning) => warning.status === "resolved" && inComparison(warning.resolutionDate))

  function hasVisibleReference(ref: EntityRef) {
    const indices = { projects: projectById, activities: activityById, contracts: contractById, milestones: milestoneById }
    return indices[ref.entity].has(ref.id)
  }

  const dependencies = view === "ttl" ? response.dependencies.filter((dependency) => hasVisibleReference(dependency.upstream)) : []
  const filterOptions: Record<FilterKey, string[]> = {
    region: distinct(scopeProjects.map((project) => project.region)),
    country: distinct(scopeProjects.filter((project) => matches(project.region, filters.region)).map((project) => project.country)),
    sector: distinct(scopeProjects.map((project) => project.sector)),
    practice: distinct(scopeProjects.map((project) => project.practice)),
    theme: distinct(scopeProjects.flatMap((project) => project.themes ?? [project.theme])),
    lead: distinct(scopeProjects.flatMap((project) => project.leads ?? [project.lead])),
    method: distinct(scopeActivities.map((activity) => activity.method)),
    stage: distinct(scopeActivities.map((activity) => activity.stage)),
    severity: distinct(scopeWarnings.map((warning) => warning.severity)),
  }
  for (const key of Object.keys(filterOptions) as FilterKey[]) {
    if (key === "country" && filters.region && filterOptions.country.length) continue
    filterOptions[key] = distinct(context.filterOptions?.[key] ?? filterOptions[key])
  }

  return {
    view, period, context, response, filters, filterOptions,
    available: Boolean(membership && asOf && response.coverage.status !== "missing"),
    projects, activities, contracts, milestones, warnings, amendments, dependencies,
    history: Object.values(filters).some(Boolean) ? [] : response.history,
    evidenceSources: response.evidenceSources,
    widgetIndicators: response.personalWidgets.indicators,
    widgets: [...(response.personalWidgets.preferences ?? DEFAULT_WIDGETS[view])].sort((a, b) => a.order - b.order),
    activeWarnings, warnedActivityIds, newWarnings, resolvedWarnings, overdueMilestones, upcomingMilestones,
    projectById, activityById, contractById, milestoneById,
    projectFor, warningRefs, warningEntity, milestoneWarning,
  }
}

export type PortfolioModel = ReturnType<typeof getPortfolioModel>
