import { useEffect, useRef, type ReactNode } from "react"
import { ArrowDownRight, ArrowUpRight } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { riskDimensionKey } from "./definitions"
import type { PortfolioModel } from "./model"
import { Dependencies } from "./summary"
import type { BreakdownSelection, Detail, Entity, EvidenceRef, EvidenceSource, Milestone, Money, Warning } from "./types"
import { EmptyState, formatDate, RISK_DIMENSIONS, safeHref } from "./shared"
import { WidgetValues, widgetEvidence, widgetScope } from "./widgets"

type DetailsProps = {
  model: PortfolioModel
  detail: Detail | null
  onInspect: (detail: Detail) => void
  onClose: () => void
  onBreakdown: (selection: BreakdownSelection) => void
  onGroup: (key: "country" | "region", value: string) => void
}

function Facts({ entries }: { entries: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm min-[400px]:grid-cols-[minmax(7rem,2fr)_3fr]">
      {entries.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="mb-2 min-w-0 break-words min-[400px]:mb-0">{value ?? "Missing"}</dd>
        </div>
      ))}
    </dl>
  )
}

function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-b pb-5 last:border-b-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  )
}

function DetailAction({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <Button type="button" variant="outline" onClick={onClick}>{children}<ArrowDownRight aria-hidden="true" /></Button>
}

function SourceLink({ href, children }: { href?: string | null; children: ReactNode }) {
  const safe = safeHref(href)
  if (!safe) return null
  return <Button asChild variant="outline"><a href={safe}>{children}<ArrowUpRight aria-hidden="true" /></a></Button>
}

function Unavailable({ children }: { children: ReactNode }) {
  return <EmptyState>{children}</EmptyState>
}

function SourceRows({ sources }: { sources: EvidenceSource[] }) {
  if (!sources.length) return <Unavailable>No sources are available.</Unavailable>
  return (
    <ul className="divide-y">
      {sources.map((source) => (
        <li key={source.id} className="space-y-2 py-3 first:pt-0">
          <p className="font-medium">{source.name}</p>
          <Facts entries={[["Reference", source.reference], ["As of", formatDate(source.asOf)], ["Freshness", source.freshness]]} />
          <SourceLink href={source.url}>Open source</SourceLink>
        </li>
      ))}
    </ul>
  )
}

function EvidenceList({ model, refs }: { model: PortfolioModel; refs?: EvidenceRef[] }) {
  if (!refs?.length) return <Unavailable>No supporting evidence is available.</Unavailable>
  const unique = new Map(refs.map((ref) => [JSON.stringify([ref.sourceId, ref.classification, ref.field]), ref]))
  return (
    <ul className="divide-y">
      {[...unique].map(([key, ref]) => {
        const source = model.evidenceSources.find((entry) => entry.id === ref.sourceId)
        return (
          <li key={key} className="space-y-2 py-3 first:pt-0">
            <div className="flex items-center gap-2">
              <span className="font-medium">{source?.name ?? ref.sourceId}</span>
              <Badge variant="outline">{ref.classification}</Badge>
            </div>
            <Facts entries={[
              ["Reference", ref.field ?? source?.reference],
              ["As of", formatDate(source?.asOf)],
              ["Freshness", source?.freshness],
            ]} />
            <SourceLink href={source?.url}>Open source</SourceLink>
          </li>
        )
      })}
    </ul>
  )
}

const entityLabel = { projects: "Project", activities: "Procurement activity", contracts: "Contract" }

function WarningList({ warnings, onInspect, showReasons }: { warnings: Warning[]; onInspect: DetailsProps["onInspect"]; showReasons?: boolean }) {
  if (!warnings.length) return <Unavailable>No active warnings in this scope.</Unavailable>
  return (
    <ul className="divide-y">
      {warnings.map((warning) => (
        <li key={warning.id} className="flex flex-wrap items-start justify-between gap-2 py-2 first:pt-0">
          <div className="min-w-0">
            <Button variant="link" onClick={() => onInspect({ kind: "warning", id: warning.id })} className="h-auto whitespace-normal p-0 text-left">{warning.title}</Button>
            {showReasons && warning.reason && <p className="mb-1">{warning.reason}</p>}
            <p className="text-xs text-muted-foreground">{warning.owner ?? "Owner missing"} · {formatDate(warning.raisedDate)}</p>
          </div>
          <Badge variant={warning.severity.toLowerCase() === "high" ? "destructive" : "outline"}>{warning.severity}</Badge>
        </li>
      ))}
    </ul>
  )
}

function warningProject(model: PortfolioModel, warning: Warning) {
  const { project } = model.warningRefs(warning)
  return project ? model.projectById.get(project) : undefined
}

function warningTarget(model: PortfolioModel, warning: Warning): { entity: Entity; id: string } | undefined {
  const { contract, activity, project } = model.warningRefs(warning)
  if (contract && model.contractById.has(contract)) return { entity: "contracts", id: contract }
  if (activity && model.activityById.has(activity)) return { entity: "activities", id: activity }
  if (project && model.projectById.has(project)) return { entity: "projects", id: project }
}

function milestonesFor(model: PortfolioModel, entity: Entity, id: string) {
  return model.milestones.filter((milestone) => {
    if (entity === "activities") return milestone.activityId === id
    if (entity === "contracts") return milestone.contractId === id
    if (milestone.contractId) return model.projectFor("contracts", milestone.contractId)?.id === id
    return milestone.activityId && model.projectFor("activities", milestone.activityId)?.id === id
  })
}

function MilestoneList({ model, milestones, onInspect, showRecord }: {
  model: PortfolioModel
  milestones: Milestone[]
  onInspect: DetailsProps["onInspect"]
  showRecord?: boolean
}) {
  if (!milestones.length) return <Unavailable>No milestones in this scope.</Unavailable>
  return (
    <ul className="divide-y">
      {milestones.map((milestone) => {
        const record = milestone.contractId ? model.contractById.get(milestone.contractId) : milestone.activityId ? model.activityById.get(milestone.activityId) : undefined
        const entity = milestone.contractId ? "contracts" : "activities"
        const project = record ? model.projectFor(entity, record.id) : undefined
        return (
          <li key={milestone.id} className="space-y-2 py-3 first:pt-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="font-medium">{milestone.name}</h4>
              {model.milestoneWarning(milestone) && <Badge variant="outline">Active warning</Badge>}
            </div>
            {showRecord && record && <Button variant="link" onClick={() => onInspect({ kind: "record", entity, id: record.id })} className="h-auto whitespace-normal p-0 text-left">{record.name}</Button>}
            <Facts entries={[
              ...(showRecord && project ? [["Project", project.name] as [string, string]] : []),
              ["Type", milestone.type],
              ["Planned date", formatDate(milestone.plannedDate)],
              ["Expected date", formatDate(milestone.expectedDate)],
              ["Completed date", formatDate(milestone.actualDate)],
              ...(milestone.reportedOn ? [["Source date", formatDate(milestone.reportedOn)] as [string, string]] : []),
              ["Status", milestone.status],
            ]} />
            {milestone.evidence?.length ? <EvidenceList model={model} refs={milestone.evidence} /> : null}
          </li>
        )
      })}
    </ul>
  )
}

function moneyText(money?: Money | null) {
  return money ? `${money.currency} ${money.amount.toLocaleString()}` : null
}

function recordDetails(model: PortfolioModel, detail: Extract<Detail, { kind: "record" }>, onInspect: DetailsProps["onInspect"]) {
  const { entity, id } = detail
  const project = model.projectFor(entity, id)
  const activity = entity === "activities" ? model.activityById.get(id) : undefined
  const contract = entity === "contracts" ? model.contractById.get(id) : undefined
  const record = entity === "projects" ? model.projectById.get(id) : activity ?? contract
  if (!record) return <Unavailable>This record is unavailable in the selected scope.</Unavailable>
  const milestones = milestonesFor(model, entity, id)
  const warnings = model.activeWarnings.filter((warning) => {
    const refs = model.warningRefs(warning)
    if (entity === "projects") return refs.project === id
    if (entity === "activities") return refs.activity === id
    return refs.contract === id
  })
  const amendments = entity === "contracts" ? model.amendments.filter((amendment) => amendment.contractId === id) : []
  const entries: [string, ReactNode][] = [["Record ID", record.id], ["Status", record.status]]
  if (entity === "projects" && project) entries.push(
    ["Country", project.country], ["Region", project.region], ["Sector", project.sector], ["Theme", project.theme],
    ["Practice", project.practice], ["Project lead", project.lead], ["Commitment", moneyText(project.commitment)],
    ["Planned disbursement", moneyText(project.plannedDisbursement)], ["Actual disbursement", moneyText(project.actualDisbursement)],
    ["Reporting date", formatDate(project.reportingDate)],
  )
  if (activity) entries.push(
    ["Project", project?.name], ["Procurement method", activity.method], ["Category", activity.category], ["Stage", activity.stage],
    ["Owner", activity.owner], ["Recorded duration", activity.durationDays == null ? null : `${activity.durationDays} days`],
    ["Start date", formatDate(activity.startDate)], ["End date", formatDate(activity.endDate)],
  )
  if (contract) entries.push(
    ["Project", project?.name], ["Owner", contract.owner], ["Contract value", moneyText(contract.value)],
    ["Start date", formatDate(contract.startDate)], ["Completion date", formatDate(contract.completionDate)],
    ["Planned physical progress", contract.plannedProgress == null ? null : `${contract.plannedProgress}%`],
    ["Actual physical progress", contract.actualProgress == null ? null : `${contract.actualProgress}%`],
    ["Progress as of", formatDate(contract.progressReportingDate)],
  )
  return (
    <>
      <DetailSection title={record.name}>
        <Facts entries={entries} />
        <div className="flex flex-wrap gap-2">
          {project && entity !== "projects" && <DetailAction onClick={() => onInspect({ kind: "record", entity: "projects", id: project.id })}>Inspect parent project</DetailAction>}
          <SourceLink href={record.url}>Open record</SourceLink>
        </div>
      </DetailSection>
      <DetailSection title="Active warnings"><WarningList warnings={warnings} onInspect={onInspect} /></DetailSection>
      <DetailSection title="Milestones"><MilestoneList model={model} milestones={milestones} onInspect={onInspect} /></DetailSection>
      {entity === "contracts" && <DetailSection title="Contract amendments">
        {amendments.length ? <ul className="space-y-4 divide-y">{amendments.map((amendment) => (
          <li key={amendment.id} className="space-y-2 pb-3">
            <p className="font-medium capitalize">{amendment.type} amendment</p>
            <Facts entries={[
              ["Status", amendment.status], ["Date", formatDate(amendment.date)], ["Reason", amendment.reason],
              ["Original date", formatDate(amendment.originalDate)], ["Revised date", formatDate(amendment.revisedDate)],
              ["Original value", moneyText(amendment.originalValue)], ["Revised value", moneyText(amendment.revisedValue)],
            ]} />
            {amendment.evidence?.length ? <EvidenceList model={model} refs={amendment.evidence} /> : null}
          </li>
        ))}</ul> : <Unavailable>No amendments in this scope.</Unavailable>}
      </DetailSection>}
      <DetailSection title="Record evidence"><EvidenceList model={model} refs={record.evidence} /></DetailSection>
    </>
  )
}

const detailTitles: Record<Detail["kind"], [string, string]> = {
  coverage: ["Data coverage and sources", "Check the scope, reporting date and sources for this portfolio."],
  dependencies: ["Potential delivery dependencies", "Review links between procurement, delivery and project milestones."],
  map: ["Geographic distribution", "Inspect the projects and warnings by country or region."],
  "risk-dimensions": ["Risk dimensions", "Select a dimension to inspect its warning records."],
  "risk-hub": ["Risk Hub preview", "Review the risk context for the selected portfolio."],
  "trend-evidence": ["Performance evidence", "Check the coverage and sources for the historical observations."],
  warning: ["Warning detail", "Review the evidence before you act on a risk signal."],
  record: ["Record preview", "Review the record in the context of the selected portfolio."],
  upcoming: ["Upcoming milestones", "Review unfinished milestones in the 30-day window."],
  widget: ["Widget detail", "Inspect the values for this widget."],
  "widget-evidence": ["Widget evidence", "Check the definition, scope and supporting sources."],
}

export function PortfolioDetails({ model, detail, onInspect, onClose, onBreakdown, onGroup }: DetailsProps) {
  const [defaultTitle, description] = detail ? detailTitles[detail.kind] : detailTitles.coverage
  const title = detail?.kind === "record" ? entityLabel[detail.entity] + " preview" : defaultTitle
  const body = detail && renderDetail({ model, detail, onInspect, onClose, onBreakdown, onGroup })
  const trigger = useRef<HTMLElement | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const scrollArea = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!detail) return
    if (scrollArea.current) scrollArea.current.scrollTop = 0
    heading.current?.focus()
  }, [detail])

  return (
    <Sheet open={Boolean(detail)} onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent
        className="portfolio-surface"
        onOpenAutoFocus={(event) => {
          trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
          event.preventDefault()
          heading.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          if (trigger.current?.isConnected) {
            event.preventDefault()
            if (document.activeElement === document.body) trigger.current.focus({ preventScroll: true })
          }
          trigger.current = null
        }}
      >
        <SheetHeader className="shrink-0 border-b px-5 py-5 pr-14 sm:px-6 sm:pr-14">
          <SheetTitle ref={heading} tabIndex={-1} className="text-lg outline-none">{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div ref={scrollArea} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm sm:px-6">{body}</div>
      </SheetContent>
    </Sheet>
  )
}

function renderDetail({ model, detail, onInspect, onClose, onBreakdown, onGroup }: DetailsProps & { detail: Detail }) {
  const reportingDate = model.context?.reportingDate
  const scope = model.context?.scopes.find((item) => item.id === model.context?.selectedScope)
  const primary = model.view === "ttl" ? "activities" : "contracts"
  const selectBreakdown = (selection: BreakdownSelection) => {
    onClose()
    onBreakdown(selection)
  }

  switch (detail.kind) {
    case "dependencies":
      return <Dependencies model={model} onInspect={onInspect} />
    case "coverage": {
      const coverage = model.response.coverage
      return (
        <>
          <DetailSection title="Current scope">
            <Facts entries={[
              ["Portfolio", model.context?.portfolio], ["Scope", scope?.label], ["Reporting date", formatDate(reportingDate)],
              ["Projects", model.available ? model.projects.length : null],
              ["Procurement activities", model.available ? model.activities.length : null],
              ["Contracts", model.available ? model.contracts.length : null],
            ]} />
          </DetailSection>
          <DetailSection title="Coverage">
            <Badge variant="outline">{coverage?.status ?? "Missing"}</Badge>
            {coverage?.limitations.length ? <ul className="list-disc space-y-1 pl-5">{coverage.limitations.map((text) => <li key={text}>{text}</li>)}</ul> : null}
            {coverage?.evidence?.length ? <EvidenceList model={model} refs={coverage.evidence} /> : null}
          </DetailSection>
          <DetailSection title="Evidence sources"><SourceRows sources={model.evidenceSources} /></DetailSection>
        </>
      )
    }
    case "map":
      return (
        <>
          <p className="text-muted-foreground">The preview uses project countries and regions.</p>
          {(["country", "region"] as const).map((key) => {
            const groups = new Map<string | null, Set<string>>()
            for (const project of model.projects) {
              const name = project[key] ?? null
              const ids = groups.get(name) ?? new Set<string>()
              ids.add(project.id)
              groups.set(name, ids)
            }
            return (
              <DetailSection key={key} title={key === "country" ? "Countries" : "Regions"}>
                {groups.size ? <ul className="divide-y">
                  {[...groups].sort(([a], [b]) => (a ?? "").localeCompare(b ?? "")).map(([name, ids]) => {
                    const count = model.activeWarnings.filter((warning) => ids.has(warningProject(model, warning)?.id ?? "")).length
                    return (
                      <li key={name ?? ""} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0">
                        <div>
                          <p className="font-medium">{name ?? "Missing location"}</p>
                          <p className="text-xs text-muted-foreground">{ids.size} {ids.size === 1 ? "project" : "projects"} · {count} active {count === 1 ? "warning" : "warnings"}</p>
                        </div>
                        {name && <Button variant="outline" size="sm" onClick={() => {
                          onClose()
                          onGroup(key, name)
                        }} aria-label={`Inspect projects in ${name}`}>Inspect projects</Button>}
                      </li>
                    )
                  })}
                </ul> : <Unavailable>No projects in this scope.</Unavailable>}
              </DetailSection>
            )
          })}
        </>
      )
    case "risk-hub":
      return (
        <>
          <DetailSection title="Current context">
            <Facts entries={[
              ["Portfolio", model.context?.portfolio], ["Scope", scope?.label],
              ["Active warnings", model.available ? model.activeWarnings.length : null],
              ["Dimensions", RISK_DIMENSIONS.length],
            ]} />
          </DetailSection>
          <DetailAction onClick={() => selectBreakdown({ tab: "signals" })}>Review contributing signals</DetailAction>
        </>
      )
    case "risk-dimensions":
      return (
        <ul className="divide-y">
          {RISK_DIMENSIONS.map((dimension) => {
            const affected = new Set(model.activeWarnings
              .filter((warning) => riskDimensionKey(warning.dimension) === riskDimensionKey(dimension))
              .map((warning) => model.warningEntity(warning)).filter(Boolean))
            return (
              <li key={dimension} className="flex items-center justify-between gap-2 py-2">
                <Button variant="link" className="h-auto whitespace-normal px-0 text-left" onClick={() => selectBreakdown({ tab: "signals", dimension })}>{dimension}</Button>
                <span className="text-muted-foreground">{model.available ? affected.size : "Missing"}</span>
              </li>
            )
          })}
        </ul>
      )
    case "warning": {
      const warning = model.warnings.find((entry) => entry.id === detail.id)
      if (!warning) return <Unavailable>This warning is unavailable in the selected scope.</Unavailable>
      const project = warningProject(model, warning)
      const target = warningTarget(model, warning)
      return (
        <>
          <DetailSection title={warning.title}>
            <div className="flex flex-wrap gap-2">
              <Badge variant={warning.severity.toLowerCase() === "high" ? "destructive" : "outline"}>{warning.severity}</Badge>
              <Badge variant="outline" className="capitalize">{warning.status}</Badge>
            </div>
            {warning.reason && <p>{warning.reason}</p>}
            {warning.factors?.length ? <ul className="list-disc space-y-1 pl-5">{warning.factors.map((factor) => <li key={factor}>{factor}</li>)}</ul> : null}
            <Facts entries={[
              ["Warning ID", warning.id], ["Type", warning.type], ["Risk dimension", warning.dimension],
              ["Project", project?.name], ["Country", project?.country], ["Owner", warning.owner],
              ["Date raised", formatDate(warning.raisedDate)], ["Review due date", formatDate(warning.dueDate)],
              ["Intervention", warning.interventionStatus],
              ...(warning.status === "resolved" ? [["Resolution date", formatDate(warning.resolutionDate)], ["Outcome", warning.outcome]] as [string, ReactNode][] : []),
            ]} />
          </DetailSection>
          {warning.nextStep && <DetailSection title="Suggested next step"><p>{warning.nextStep}</p></DetailSection>}
          <DetailSection title="Supporting evidence"><EvidenceList model={model} refs={warning.evidence} /></DetailSection>
          <div className="flex flex-wrap gap-2">
            {target && <DetailAction onClick={() => onInspect({ kind: "record", ...target })}>Inspect affected record</DetailAction>}
            {project && target?.entity !== "projects" && <DetailAction onClick={() => onInspect({ kind: "record", entity: "projects", id: project.id })}>Inspect project</DetailAction>}
            <SourceLink href={warning.url}>Open alert detail</SourceLink>
          </div>
        </>
      )
    }
    case "record":
      return recordDetails(model, detail, onInspect)
    case "upcoming": {
      const milestones = model.upcomingMilestones
        .filter((milestone) => primary === "contracts" ? milestone.type !== "procurement" : milestone.type === "procurement")
        .filter((milestone) => !detail.id || milestone.id === detail.id || (primary === "contracts" ? milestone.contractId : milestone.activityId) === detail.id)
        .sort((a, b) => (a.plannedDate ?? "").localeCompare(b.plannedDate ?? ""))
      return (
        <DetailSection title={primary === "contracts" ? "Contract milestones and obligations" : "Procurement milestones"}>
          <Facts entries={[["Window begins", formatDate(model.context?.upcomingPeriod.from)], ["Window ends", formatDate(model.context?.upcomingPeriod.to)]]} />
          <MilestoneList model={model} milestones={milestones} onInspect={onInspect} showRecord />
        </DetailSection>
      )
    }
    case "trend-evidence":
      return (
        <>
          <DetailSection title="Current snapshot">
            <Facts entries={[["Reporting date", formatDate(reportingDate)]]} />
            <Button variant="link" className="h-auto p-0" onClick={() => onInspect({ kind: "coverage" })}>Inspect data coverage</Button>
          </DetailSection>
          <DetailSection title="Historical observations">
            {model.history.length ? <ul className="divide-y">
              {model.history.map((point) => (
                <li key={point.date} className="space-y-2 py-3 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2"><p className="font-medium">{formatDate(point.date)}</p><Badge variant="outline">{point.coverage.status}</Badge></div>
                  {point.coverage.limitations.map((text) => <p className="text-muted-foreground" key={text}>{text}</p>)}
                  <EvidenceList model={model} refs={point.coverage.evidence} />
                </li>
              ))}
            </ul> : <Unavailable>No historical observations are available.</Unavailable>}
          </DetailSection>
          <DetailAction onClick={() => selectBreakdown({ tab: "trends" })}>Review performance trends</DetailAction>
        </>
      )
    case "widget":
    case "widget-evidence": {
      const widget = model.widgets.find((item) => item.id === detail.id)
      if (!widget) return <Unavailable>This widget is unavailable.</Unavailable>
      const indicator = model.widgetIndicators.find((item) => item.id === widget.indicator)
      return (
        <>
          <DetailSection title={widget.title}>
            {detail.kind === "widget" ? <WidgetValues model={model} widget={widget} expanded /> : <Facts entries={[
              ["Indicator", indicator?.label ?? widget.title], ["Group by", widget.group ?? "None"],
              ["Scope", widgetScope(widget)], ["Reporting date", formatDate(reportingDate)],
            ]} />}
          </DetailSection>
          {detail.kind === "widget-evidence"
            ? <DetailSection title="Supporting evidence"><EvidenceList model={model} refs={widgetEvidence(model, widget)} /></DetailSection>
            : <DetailAction onClick={() => onInspect({ kind: "widget-evidence", id: widget.id })}>View evidence</DetailAction>}
        </>
      )
    }
  }
}
