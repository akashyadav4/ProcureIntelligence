import { useState, type ReactNode } from "react"
import { ExternalLink, Search, ShieldAlert, SquareChartGantt } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { VIEWS } from "./definitions"
import { getPortfolioModel, type PortfolioModel } from "./model"
import { EmptyState, formatDate } from "./shared"
import { TrendChart, trendMonths } from "./trends"
import type { BreakdownSelection, Detail, Money } from "./types"

import { cn } from "@/lib/utils"
import dashboard from "@/app/(spaces)/shared/dashboard.module.css"
import styles from "./portfolio.module.css"
import { SignalList } from "./signals"

type Entity = NonNullable<BreakdownSelection["entity"]>

type BreakdownProps = {
  model: PortfolioModel
  selection: BreakdownSelection
  onSelection: (selection: BreakdownSelection) => void
  onInspect: (detail: Detail) => void
  onGroup: (key: "country" | "region", value: string) => void
}

const entityLabels = {
  activities: "Procurement activities",
  projects: "Projects",
  contracts: "Contracts",
  countries: "Countries",
  regions: "Regions",
} satisfies Record<Entity, string>

const recordFilters = {
  "active-projects": "Active projects",
  delayed: "Overdue milestones",
  upcoming: "Upcoming milestones",
  "warned-upcoming": "Upcoming milestones with warnings",
  amendments: "Recorded amendments",
}

type Row = { id: string; search: string; cells: ReactNode[] }
type RecordTable = { headers: string[]; rows: Row[] }

export function PortfolioBreakdown(props: BreakdownProps) {
  const { model, selection, onSelection, onInspect } = props
  const { tab, dimension, recordFilter } = selection
  const isSignals = tab === "signals"
  const HeadingIcon = isSignals ? ShieldAlert : SquareChartGantt
  const recordModel = recordFilter ? getPortfolioModel(model.response, {
    view: model.view, scope: model.context.selectedScope, period: model.period,
    filters: { [recordFilter.key]: recordFilter.value },
  }) : model
  const isContract = model.view === "contract_manager"
  const entity = selection.entity ?? VIEWS[model.view].entity
  const [searchRevision, setSearchRevision] = useState(0)
  const reset = () => {
    setSearchRevision((revision) => revision + 1)
    onSelection({ tab, entity })
  }

  return (
    <Card className={cn(dashboard.card, "gap-0 py-0")}>
      <CardHeader className="flex flex-wrap items-start justify-between gap-3 px-4 py-5 sm:px-6">
        <CardTitle className={styles.panelTitle}>
          <span className={dashboard.icon}><HeadingIcon size={18} aria-hidden="true" /></span>
          <h2>{isSignals ? "Unresolved signals" : isContract ? "Contract delivery breakdown" : "Project package breakdown"}</h2>
          {isSignals && <span className={dashboard.count}>{model.activeWarnings.length.toLocaleString()}</span>}
        </CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          {(tab === "projects" || dimension) && <Button variant="ghost" size="sm" onClick={reset}>Clear selection</Button>}
          {!isSignals && <Button variant="outline" size="sm" onClick={() => onInspect({ kind: "map" })}>
            View on map <ExternalLink aria-hidden="true" />
          </Button>}
        </div>
      </CardHeader>
      <Tabs
        value={tab}
        onValueChange={(value) => onSelection({ tab: value as BreakdownSelection["tab"], entity })}
        className="gap-0"
      >
        <div className="border-b px-4 sm:px-6">
          <TabsList aria-label="Portfolio breakdown">
            <TabsTrigger value="signals">Signals</TabsTrigger>
            <TabsTrigger value="projects">{isContract ? "Contracts" : "Projects"}</TabsTrigger>
            <TabsTrigger value="trends">Trends</TabsTrigger>
          </TabsList>
        </div>
        {tab === "trends" ? (
          <TabsContent value="trends">
            <TrendPanel model={model} onInspect={onInspect} />
          </TabsContent>
        ) : isSignals ? (
          <TabsContent value="signals">
            <SignalList key={dimension ?? "all"} model={model} dimension={dimension} onInspect={onInspect} />
          </TabsContent>
        ) : (
          <TabsContent value="projects">
            <BreakdownTable
              {...props}
              model={recordModel}
              entity={entity}
              criteria={JSON.stringify([entity, selection.selection, recordFilter, searchRevision])}
            />
          </TabsContent>
        )}
      </Tabs>
    </Card>
  )
}

function BreakdownTable({ model, selection, entity, criteria, onSelection, onInspect, onGroup }: BreakdownProps & { entity: Entity; criteria: string }) {
  const [previousCriteria, setPreviousCriteria] = useState(criteria)
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(0)
  // Keep focus on the filter control when the result set changes.
  if (criteria !== previousCriteria) {
    setPreviousCriteria(criteria)
    setQuery("")
    setPage(0)
  }
  const filter = selection.selection
  const { headers, rows } = entity === "countries" || entity === "regions"
    ? groupTable(model, entity === "countries" ? "country" : "region", onGroup)
    : recordTable(model, entity, filter, onInspect)
  const normalizedQuery = query.trim().toLowerCase()
  const records = rows.filter((row) => row.search.includes(normalizedQuery))
  const pageSize = 6
  const currentPage = Math.min(page, Math.max(0, Math.ceil(records.length / pageSize) - 1))
  const start = currentPage * pageSize
  const end = Math.min(start + pageSize, records.length)
  const missing = !model.available && !rows.length

  return (
    <CardContent className="space-y-4 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={entity} onValueChange={(value) => onSelection({ ...selection, entity: value as Entity, selection: undefined })}>
          <SelectTrigger aria-label="Show records by entity" className="min-w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(entityLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="relative w-full sm:w-56">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search records"
            placeholder="Search records"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setPage(0)
            }}
            className={styles.searchInput}
          />
        </div>
        {selection.recordFilter && <Badge variant="secondary">{selection.recordFilter.value}</Badge>}
        {filter && Object.hasOwn(recordFilters, filter) && (
          <Badge variant="secondary">{recordFilters[filter as keyof typeof recordFilters]}</Badge>
        )}
      </div>
      {records.length ? (
        <Table aria-label={entityLabels[entity]}>
          <TableHeader>
            <TableRow>
              {headers.map((header) => (
                <TableHead key={header} scope="col" className="min-w-28 whitespace-normal">{header}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.slice(start, end).map((row) => (
              <TableRow key={row.id}>
                {row.cells.map((cell, index) => (
                  <TableCell key={headers[index]} className="max-w-64 py-2 align-top whitespace-normal">{cell}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyState>
          {missing ? "Records are unavailable for this scope." : "No records match this selection."}
        </EmptyState>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span aria-live="polite" className="tabular-nums">
          {records.length ? `${start + 1}–${end} of ${records.length} records` : missing ? "Record count unavailable" : "0 records"}
        </span>
        <div className="flex items-center gap-2" role="group" aria-label="Table pages">
          <Button size="sm" variant="outline" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button>
          <Button size="sm" variant="outline" disabled={end === records.length} onClick={() => setPage(currentPage + 1)}>Next</Button>
        </div>
      </div>
    </CardContent>
  )
}

function CellPair({ primary, secondary }: { primary: ReactNode; secondary?: ReactNode }) {
  return (
    <div className="space-y-1">
      <div>{primary ?? "Not recorded"}</div>
      {secondary != null && <div className="text-xs text-muted-foreground">{secondary}</div>}
    </div>
  )
}

function RowLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <Button variant="link" size="sm" onClick={onClick} className="h-auto min-h-6 justify-start whitespace-normal p-0 text-left">
      {children}
    </Button>
  )
}

function searchText(...values: Array<string | null | undefined>) {
  return values.join(" ").toLowerCase()
}

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 1 })

function displayNumber(value: number | null | undefined, unit = "") {
  return value == null ? "Not recorded" : `${number.format(value)}${unit}`
}

function percentage(numerator: number | null | undefined, denominator: number | null | undefined) {
  return numerator == null || denominator == null || denominator <= 0 ? null : numerator / denominator * 100
}

function groupTable(model: PortfolioModel, key: "country" | "region", onGroup: BreakdownProps["onGroup"]): RecordTable {
  const names = [...new Set(model.projects.map((project) => project[key] || "Not recorded"))].sort()
  const delayedActivityIds = new Set(model.overdueMilestones.filter(({ type }) => type === "procurement").map(({ activityId }) => activityId))
  const rows = names.map((name) => {
    const projects = model.projects.filter((project) => (project[key] || "Not recorded") === name)
    const projectIds = new Set(projects.map(({ id }) => id))
    const activities = model.activities.filter(({ projectId }) => projectIds.has(projectId))
    const warnings = model.activeWarnings.filter((warning) => projectIds.has(model.warningRefs(warning).project ?? ""))
    const delayed = activities.filter(({ id }) => delayedActivityIds.has(id)).length
    const highRisk = new Set(
      warnings
        .filter((warning) => warning.severity.toLowerCase() === "high")
        .map((warning) => model.warningRefs(warning).project),
    )
    const rate = model.context.reportingDate ? percentage(delayed, activities.length) : null
    return {
      id: name,
      search: searchText(name),
      cells: [
        name === "Not recorded" ? name : <RowLink onClick={() => onGroup(key, name)}>{name}</RowLink>,
        projects.length,
        activities.length,
        displayNumber(rate, "%"),
        highRisk.size,
        warnings.length,
      ],
      rate,
    }
  })
  return {
    headers: [key === "country" ? "Country" : "Region", "Projects", "Activities", "Delayed activity rate", "High-risk projects", "Active warnings"],
    rows: rows.sort((left, right) => (right.rate ?? -1) - (left.rate ?? -1)),
  }
}

const tableHeaders = {
  projects: ["Project", "Country / sector", "Activities", "Disbursement vs. plan", "Active warnings", "Risk signal"],
  activities: ["Activity", "Project / country", "Method", "Stage", "Delay / next milestone", "Duration / last completed milestone", "Active warnings"],
  contracts: ["Contract", "Project / country", "Contract value", "Planned / actual progress", "Delivery delay", "Next milestone / amendment", "Active warnings"],
}

function recordTable(model: PortfolioModel, entity: keyof typeof tableHeaders, filter: string | undefined, onInspect: BreakdownProps["onInspect"]): RecordTable {
  const rows = model[entity].flatMap((record) => {
    const { id, name } = record
    const project = model.projectFor(entity, id)
    const matchesMilestone = (milestone: PortfolioModel["milestones"][number]) => {
      if (entity === "activities") return milestone.type === "procurement" && milestone.activityId === id
      if (entity === "contracts") return milestone.type !== "procurement" && milestone.contractId === id
      const projectId = milestone.contractId
        ? model.projectFor("contracts", milestone.contractId)?.id
        : model.activityById.get(milestone.activityId ?? "")?.projectId
      return projectId === id
    }
    const overdue = model.overdueMilestones.filter(matchesMilestone)
    const upcoming = model.upcomingMilestones.filter(matchesMilestone)
    const amendmentCount = model.amendments.filter((amendment) => amendment.contractId === id).length
    if (
      (filter === "active-projects" && project?.status.trim().toLowerCase() !== "active")
      || (filter === "delayed" && !overdue.length)
      || (filter === "upcoming" && !upcoming.length)
      || (filter === "warned-upcoming" && (!upcoming.length || !model.warnedActivityIds.has(id)))
      || (filter === "amendments" && !amendmentCount)
    ) return []

    const warnings = model.activeWarnings.filter((warning) => {
      if (entity === "projects") return model.warningRefs(warning).project === id
      const { contract, activity } = model.warningRefs(warning)
      return entity === "contracts" ? contract === id : activity === id
    })
    const high = warnings.filter((warning) => warning.severity.toLowerCase() === "high").length
    const base = <CellPair primary={<RowLink onClick={() => onInspect({ kind: "record", entity, id })}>{name}</RowLink>} secondary={id} />
    let cells: ReactNode[]
    let search = searchText(id, name, project?.name, project?.country, project?.region)
    const nextDate = upcoming
      .map((milestone) => milestone.plannedDate)
      .filter((date): date is string => Boolean(date))
      .sort()
      .at(0)
    const longestDelay = Math.max(0, ...overdue.map((milestone) => milestone.daysLate ?? daysBetween(milestone.plannedDate, model.context.reportingDate) ?? 0))
    const delay = overdue.length
      ? longestDelay ? `${longestDelay} days overdue` : "Overdue"
      : model.available ? "No recorded delay" : "Not recorded"
    const next = nextDate ? `Due ${formatDate(nextDate)}` : undefined
    const projectCell = <CellPair primary={project?.name} secondary={project?.country} />

    if (entity === "activities") {
      const activity = model.activityById.get(id)
      const latest = model.milestones
        .filter((milestone) => matchesMilestone(milestone) && milestone.actualDate)
        .sort((left, right) => (right.actualDate ?? "").localeCompare(left.actualDate ?? ""))[0]
      const drift = daysBetween(latest?.plannedDate, latest?.actualDate)
      const performance = drift == null ? undefined : drift > 0 ? `${drift} days late` : "On time"
      cells = [
        base, projectCell, activity?.method || "Not recorded", activity?.stage || "Not recorded",
        <CellPair key="delay" primary={delay} secondary={next} />,
        <CellPair key="duration" primary={displayNumber(activity?.durationDays ?? daysBetween(activity?.startDate, activity?.endDate), " days")} secondary={performance} />,
        warnings.length,
      ]
      search += ` ${searchText(activity?.method, activity?.stage)}`
    } else if (entity === "contracts") {
      const contract = model.contractById.get(id)
      cells = [
        base, projectCell, displayMoney(contract?.value),
        `${displayNumber(contract?.plannedProgress, "%")} / ${displayNumber(contract?.actualProgress, "%")}`,
        delay,
        <CellPair key="milestones"
          primary={next ?? "No upcoming date"}
          secondary={model.response.missingMetrics?.includes("amendments") ? "Amendment data unavailable"
            : amendmentCount ? `${amendmentCount} recorded amendment${amendmentCount === 1 ? "" : "s"}` : "No recorded amendment"}
        />,
        warnings.length,
      ]
    } else {
      const planned = project?.plannedDisbursement
      const actual = project?.actualDisbursement
      const progress = planned?.currency === actual?.currency ? percentage(actual?.amount, planned?.amount) : null
      cells = [
        base,
        <CellPair key="country" primary={project?.country} secondary={project?.sector} />,
        model.activities.filter((activity) => activity.projectId === id).length,
        <CellPair key="disbursement"
          primary={actual || planned ? `${displayMoney(actual)} / ${displayMoney(planned)}` : "Not recorded"}
          secondary={progress == null ? undefined : `${displayNumber(progress, "%")} of plan`}
        />,
        warnings.length,
        <Badge key="flag" variant="outline">{high ? "High" : warnings.length ? "Watch" : "No flag"}</Badge>,
      ]
      search += ` ${searchText(project?.sector, project?.status)}`
    }

    return [{ id, cells, search, high, longestDelay }]
  })

  return {
    headers: tableHeaders[entity],
    rows: rows.sort((left, right) => right.high - left.high || right.longestDelay - left.longestDelay || left.id.localeCompare(right.id)),
  }
}

function daysBetween(start: string | null | undefined, end: string | null | undefined) {
  if (!start || !end) return null
  const difference = Math.round((Date.parse(end.slice(0, 10)) - Date.parse(start.slice(0, 10))) / 86_400_000)
  return Number.isFinite(difference) ? difference : null
}

function displayMoney(money: Money | null | undefined) {
  return money ? `${number.format(money.amount)} ${money.currency}` : "Not recorded"
}

function TrendPanel({ model, onInspect }: Pick<BreakdownProps, "model" | "onInspect">) {
  const filtered = Object.values(model.filters).some(Boolean)
  const delayedActivities = new Set(
    model.overdueMilestones.filter((milestone) => milestone.type === "procurement" && milestone.activityId).map((milestone) => milestone.activityId),
  ).size
  const delayedContracts = new Set(
    model.overdueMilestones.flatMap(({ type, contractId }) => type !== "procurement" && contractId ? [contractId] : []),
  ).size
  const current = [
    delayedActivities,
    percentage(delayedActivities, model.activities.length),
    delayedContracts,
    portfolioDisbursement(model),
  ]
  const metrics = [
    { label: "Delayed activities", unit: "" },
    { label: "Delayed activity rate", unit: "%" },
    { label: "Delayed contracts", unit: "" },
    { label: "Disbursement vs. plan", unit: "%" },
  ]
  const months = trendMonths(model).map(({ label, current: isCurrent, observation }) => ({
    label,
    values: isCurrent ? current : [
      observation?.delayedActivities ?? null,
      percentage(observation?.delayedActivities, observation?.monitoredActivities),
      observation?.delayedContracts ?? null,
      percentage(observation?.actualDisbursement, observation?.plannedDisbursement),
    ],
  }))

  return (
    <CardContent className="space-y-4 px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{filtered ? "Clear the filters to see six months of data for this scope." : "Six months of data for the selected portfolio."}</p>
        <Button variant="outline" size="sm" onClick={() => onInspect({ kind: "trend-evidence" })}>Trend definitions and evidence</Button>
      </div>
      {!filtered && <div className="grid gap-x-6 gap-y-4 lg:grid-cols-2">
        {metrics.map(({ label, unit }, index) => {
          const points = months.map((month) => {
            const value = month.values[index]
            return { label: month.label, value: value == null ? null : Math.round(value * 10) / 10 }
          })
          return (
            <section key={label} aria-label={label} className="min-w-0 space-y-2 border-t pt-3">
              <h3 className="text-sm font-medium">{label}</h3>
              <TrendChart points={points} unit={unit} />
            </section>
          )
        })}
      </div>}
    </CardContent>
  )
}

function portfolioDisbursement(model: PortfolioModel) {
  const money = model.projects.flatMap(({ plannedDisbursement, actualDisbursement }) => (
    [plannedDisbursement, actualDisbursement]
  ))
  if (!money.length || !money.every((item) => item != null)) return null

  const sameCurrency = money.every(({ currency }) => currency === money[0].currency)
  let planned = 0
  let actual = 0
  for (const [index, amount] of money.entries()) {
    const value = sameCurrency || amount.currency === "USD" ? amount.amount : amount.usdAmount
    if (value == null) return null
    if (index % 2 === 0) planned += value
    else actual += value
  }
  return percentage(actual, planned)
}
