import { ChartColumn, Maximize2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getPortfolioModel, type PortfolioModel } from "./model"
import { cn } from "@/lib/utils"
import dashboard from "@/app/(spaces)/shared/dashboard.module.css"
import styles from "./portfolio.module.css"
import { EmptyState } from "./shared"
import type { Detail, EvidenceRef, Money, Project, WidgetMetric } from "./types"

type Widget = PortfolioModel["widgets"][number]

export function PortfolioWidgets({ model, onInspect }: {
  model: PortfolioModel
  onInspect: (detail: Detail) => void
}) {
  return (
    <section aria-labelledby="widgets-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="widgets-heading" className="text-lg font-semibold">My widgets</h2>
      </div>
      {model.widgets.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {model.widgets.map((widget) => <WidgetCard key={widget.id} model={model} widget={widget} onInspect={onInspect} />)}
        </div>
      ) : <EmptyState>No widgets are available.</EmptyState>}
    </section>
  )
}

type Observation = {
  project?: Project
  method?: string | null
  value: number | null
  denominator?: number
  evidence?: EvidenceRef[]
}

function comparableAmount(money: Money | null | undefined) {
  return money?.usdAmount ?? (money?.currency === "USD" ? money.amount : null)
}

function observations(model: PortfolioModel, indicator: WidgetMetric): Observation[] {
  const overdueActivities = new Map(model.overdueMilestones.filter((milestone) => milestone.type === "procurement").map((milestone) => [milestone.activityId, milestone]))
  const overdueContracts = new Map(model.overdueMilestones.filter((milestone) => milestone.type !== "procurement").map((milestone) => [milestone.contractId, milestone]))
  const upcomingActivities = new Map(model.upcomingMilestones.filter((milestone) => milestone.type === "procurement").map((milestone) => [milestone.activityId, milestone]))

  switch (indicator) {
    case "activity-count":
    case "average-duration":
    case "delayed-activities":
    case "upcoming-activities":
      return model.activities.map((activity) => {
        const milestone = indicator === "delayed-activities" ? overdueActivities.get(activity.id) : upcomingActivities.get(activity.id)
        const value = indicator === "activity-count" ? 1 : indicator === "average-duration" ? activity.durationDays ?? null : Number(Boolean(milestone))
        return { project: model.projectFor("activities", activity.id), method: activity.method, value, denominator: indicator === "average-duration" ? 1 : undefined, evidence: [...activity.evidence ?? [], ...milestone?.evidence ?? []] }
      })
    case "upcoming-milestones":
      return model.upcomingMilestones.filter((milestone) => milestone.type === "procurement").map((milestone) => ({
        project: milestone.activityId ? model.projectFor("activities", milestone.activityId) : undefined,
        method: milestone.activityId ? model.activityById.get(milestone.activityId)?.method : undefined,
        value: 1,
        evidence: milestone.evidence,
      }))
    case "contract-value":
    case "delayed-contracts":
      return model.contracts.map((contract) => {
        const milestone = overdueContracts.get(contract.id)
        return {
          project: model.projectFor("contracts", contract.id),
          method: contract.activityId ? model.activityById.get(contract.activityId)?.method : undefined,
          value: indicator === "contract-value" ? comparableAmount(contract.value) : Number(Boolean(milestone)),
          evidence: [...contract.evidence ?? [], ...milestone?.evidence ?? []],
        }
      })
    case "active-warnings":
      return model.activeWarnings.map((warning) => {
        const { activity, project } = model.warningRefs(warning)
        return {
          project: project ? model.projectById.get(project) : undefined,
          method: activity ? model.activityById.get(activity)?.method : undefined,
          value: 1,
          evidence: warning.evidence,
        }
      })
    case "disbursement": {
      const currencies = new Set(model.projects.flatMap((project) => [project.plannedDisbursement?.currency, project.actualDisbursement?.currency]).filter(Boolean))
      const amount = (money: Money | null | undefined) => currencies.size === 1 ? money?.amount : comparableAmount(money)
      return model.projects.map((project) => {
        const denominator = amount(project.plannedDisbursement)
        const value = amount(project.actualDisbursement)
        return { project, value: denominator && denominator > 0 ? value ?? null : null, denominator: denominator ?? undefined, evidence: project.evidence }
      })
    }
  }
}

function widgetModel(model: PortfolioModel, widget: Widget) {
  if (widget.scope === "follow") return model
  const { id } = widget.scope
  if (!model.context?.scopes.some((scope) => scope.id === id)) return null
  return getPortfolioModel(model.response, { view: model.view, scope: id, period: model.period, filters: {} })
}

export function widgetEvidence(model: PortfolioModel, widget: Widget) {
  const sourceModel = widgetModel(model, widget)
  const refs = [
    ...model.widgetIndicators.find((indicator) => indicator.id === widget.indicator)?.evidence ?? [],
    ...(sourceModel?.available ? observations(sourceModel, widget.indicator).flatMap((observation) => observation.evidence ?? []) : []),
  ]
  return refs
}

export function widgetScope(widget: Widget) {
  return widget.scope === "follow" ? "Follows portfolio filters" : widget.scope.label
}

const valueFormatter = new Intl.NumberFormat("en", { maximumFractionDigits: 1 })
const usdFormatter = new Intl.NumberFormat("en", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 })

function displayValue(value: number | null, indicator: WidgetMetric) {
  if (value === null) return "Missing"
  if (indicator === "contract-value") return usdFormatter.format(value)
  if (indicator === "average-duration") return valueFormatter.format(value) + " days"
  if (indicator === "disbursement") return valueFormatter.format(value * 100) + "%"
  return valueFormatter.format(value)
}

export function WidgetValues({ model, widget, expanded = false }: { model: PortfolioModel; widget: Widget; expanded?: boolean }) {
  const sourceModel = widgetModel(model, widget)
  const indicator = model.widgetIndicators.find((item) => item.id === widget.indicator)
  const group = widget.visualization === "kpi" ? null : widget.group
  if (!sourceModel?.available) return <p className="text-sm text-muted-foreground">Data is unavailable for this scope.</p>
  if (group && indicator && !indicator.groups.includes(group)) return <p className="text-sm text-muted-foreground">This indicator does not support the selected grouping.</p>

  const buckets = new Map<string, { label: string; count: number; known: number; value: number; denominator: number }>()
  for (const observation of observations(sourceModel, widget.indicator)) {
    const label = group === "method" ? observation.method : group === "project" ? observation.project?.name : group ? observation.project?.[group] : "Total"
    const key = (group === "project" ? observation.project?.id : label) ?? ""
    const bucket = buckets.get(key) ?? { label: label ?? "Missing group", count: 0, known: 0, value: 0, denominator: 0 }
    bucket.count++
    if (observation.value !== null) {
      bucket.known++
      bucket.value += observation.value
      bucket.denominator += observation.denominator ?? 0
    }
    buckets.set(key, bucket)
  }
  const rows = [...buckets].map(([key, bucket]) => ({
    key,
    ...bucket,
    metric: bucket.known ? (bucket.denominator ? bucket.value / bucket.denominator : bucket.value) : null,
  })).sort((a, b) => (b.metric ?? -Infinity) - (a.metric ?? -Infinity) || a.label.localeCompare(b.label))
  if (!rows.length) return <p className="text-sm text-muted-foreground">No contributing records in this scope.</p>
  const shown = expanded ? rows : rows.slice(0, 5)
  const max = Math.max(1, ...shown.map((row) => row.metric ?? 0))
  const partial = rows.some((row) => row.known > 0 && row.known < row.count)

  if (widget.visualization === "kpi") return (
    <div className="space-y-2">
      <p className="text-2xl font-semibold tabular-nums">{displayValue(rows[0].metric, widget.indicator)}</p>
      {partial && <p className="text-xs text-muted-foreground">Some records have missing values.</p>}
    </div>
  )
  return (
    <div className="space-y-2">
      {widget.visualization === "table" ? (
        <Table>
          <TableHeader>
            <TableRow><TableHead className="capitalize">{group ?? "Group"}</TableHead><TableHead className="text-right">{indicator?.label ?? "Value"}</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((row) => (
              <TableRow key={row.key}>
                <TableCell className="whitespace-normal">{row.label}</TableCell>
                <TableCell className="text-right tabular-nums">{displayValue(row.metric, widget.indicator)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <ul aria-label={indicator?.label ?? widget.title} className="space-y-3">
          {shown.map((row) => (
            <li key={row.key} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm"><span>{row.label}</span><span className="shrink-0 font-medium tabular-nums">{displayValue(row.metric, widget.indicator)}</span></div>
              <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, row.metric ?? 0) / max * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
      {partial && <p className="text-xs text-muted-foreground">Some records have missing values.</p>}
      {shown.length < rows.length && <p className="text-xs text-muted-foreground">Showing {shown.length} of {rows.length} groups.</p>}
    </div>
  )
}

function WidgetCard({ model, widget, onInspect }: { model: PortfolioModel; widget: Widget; onInspect: (detail: Detail) => void }) {
  const indicator = model.widgetIndicators.find((item) => item.id === widget.indicator)
  const sources = [...new Set(indicator?.evidence?.map(({ sourceId }) => model.evidenceSources.find((source) => source.id === sourceId)?.name).filter(Boolean))]
  return (
    <Card className={cn(dashboard.card, "gap-4", widget.size === "wide" && "md:col-span-2")}>
      <CardHeader className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <CardTitle className={styles.panelTitle}><span className={dashboard.icon}><ChartColumn size={18} aria-hidden="true" /></span><h3>{widget.title}</h3></CardTitle>
        <Button variant="ghost" size="sm" onClick={() => onInspect({ kind: "widget", id: widget.id })} aria-label={`Expand ${widget.title}`}>
          Expand <Maximize2 aria-hidden="true" />
        </Button>
      </CardHeader>
      <CardContent className="grow"><WidgetValues model={model} widget={widget} /></CardContent>
      <CardFooter className="flex flex-wrap justify-between gap-2">
        <p className="text-xs text-muted-foreground">{[...sources, widgetScope(widget)].join(" · ")}</p>
        <Button variant="outline" size="sm" onClick={() => onInspect({ kind: "widget-evidence", id: widget.id })} aria-label={`Evidence for ${widget.title}`}>Evidence</Button>
      </CardFooter>
    </Card>
  )
}
