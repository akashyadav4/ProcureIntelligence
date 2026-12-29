import type { ReactNode } from 'react'
import { ArrowRight, CalendarDays, ChartNoAxesCombined, Clock3, FolderKanban, GitBranch, ScrollText, ShieldAlert, type LucideIcon } from 'lucide-react'
import styles from './portfolio.module.css'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import dashboard from '@/app/(spaces)/shared/dashboard.module.css'
import type { PortfolioModel } from './model'
import { EmptyState, formatDate, safeHref, warningLevel, warningLevels } from './shared'
import { TrendChart, trendMonths } from './trends'
import type { BreakdownSelection, Detail, EntityRef, Milestone } from './types'

interface SummaryProps {
  model: PortfolioModel
  onInspect: (detail: Detail) => void
  onBreakdown: (selection: BreakdownSelection) => void
  onStage: (stage: string) => void
  children: ReactNode
}

interface Indicator {
  label: string
  description: string
  value: number | null
  target: BreakdownSelection
  Icon: LucideIcon
  alert?: boolean
}

const linkClass = 'h-auto whitespace-normal px-0 py-1 text-left'
const descriptionClass = 'text-sm text-muted-foreground'

function Count({ value }: { value: number | null }) {
  return value == null ? <><span aria-hidden="true">—</span><span className="sr-only">Data unavailable</span></> : value.toLocaleString()
}

function Panel({ title, Icon, description, actions, children }: {
  title: string
  Icon: LucideIcon
  description?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <Card className={cn(dashboard.card, "gap-4")} role="region" aria-label={title}>
      <CardHeader className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-0">
          <CardTitle className={styles.panelTitle}><span className={dashboard.icon}><Icon size={18} aria-hidden="true" /></span><h2>{title}</h2></CardTitle>
          {description && <CardDescription className="mt-1.5">{description}</CardDescription>}
        </div>
        {actions && <CardAction className="flex flex-wrap items-center gap-x-3 gap-y-1">{actions}</CardAction>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function LinkAction({ children, onClick, arrow = false, label }: {
  children: ReactNode
  onClick: () => void
  arrow?: boolean
  label?: string
}) {
  return (
    <Button type="button" variant="link" className={linkClass} onClick={onClick} aria-label={label}>
      {children}{arrow && <ArrowRight aria-hidden="true" />}
    </Button>
  )
}

function Health({ model, indicators, onSelect }: { model: PortfolioModel; indicators: Indicator[]; onSelect: SummaryProps['onBreakdown'] }) {
  const { reportingDate } = model.context
  const counts = new Map<string, number>([['high', 0], ['medium', 0], ['low', 0]])
  for (const warning of model.activeWarnings) {
    const level = warningLevel(warning)
    counts.set(level, (counts.get(level) ?? 0) + 1)
  }
  const ordered = [...warningLevels.filter((level) => counts.has(level)), ...[...counts.keys()].filter((level) => !warningLevels.some((known) => known === level))]
  return (
    <section className={dashboard.split} aria-label="Portfolio health">
      <div className={dashboard.splitMain}>
        <header className={styles.healthHead}>
          <div className={styles.panelTitle}>
            <span className={dashboard.icon}><ChartNoAxesCombined size={18} aria-hidden="true" /></span>
            <h2>Portfolio health</h2>
          </div>
          {reportingDate && <time dateTime={reportingDate}>As of {formatDate(reportingDate)}</time>}
        </header>
        <ul className={styles.metrics}>
          {indicators.map(({ label, description, value, target, Icon, alert }) => (
            <li key={label} className="min-w-0">
              <Button type="button" variant="ghost" className={styles.metric} data-alert={alert && Boolean(value)}
                disabled={!model.available || value == null} onClick={() => onSelect(target)}>
                <span className={styles.metricValue}><Count value={model.available ? value : null} /></span>
                <Icon aria-hidden="true" />
                <span className={styles.metricLabel}>{label}</span>
                <span className={styles.metricNote}>{description}</span>
              </Button>
            </li>
          ))}
        </ul>
      </div>
      <aside className={cn(dashboard.splitAside, styles.riskOverview)} aria-label="Signals by severity">
        <div className={styles.riskHeading}>
          <h3>Signals by severity</h3><span className={dashboard.count}>{model.activeWarnings.length.toLocaleString()}</span>
        </div>
        <dl className={dashboard.levels}>{ordered.map((level) => {
          const count = counts.get(level) ?? 0
          return <div key={level} data-level={level} data-some={count > 0}>
            <dt className="capitalize">{level}</dt><dd>{count.toLocaleString()}</dd>
          </div>
        })}</dl>
        <Button type="button" className="justify-self-start" onClick={() => onSelect({ tab: 'signals' })}>
          <ShieldAlert aria-hidden="true" /> Review signals <ArrowRight aria-hidden="true" />
        </Button>
      </aside>
    </section>
  )
}

function distinct<Id>(values: Id[]) {
  return new Set(values.filter((value) => value != null))
}

interface Comparison {
  id: string
  label: string
  first: number
  second: number
}

function Comparisons({ rows, labels, onSelect, percent = false }: {
  rows: Comparison[]
  labels: [string, string]
  onSelect: (id: string) => void
  percent?: boolean
}) {
  const maximum = percent ? 100 : Math.max(1, ...rows.flatMap(({ first, second }) => [first, second]))
  return (
    <>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {labels.map((label, index) => (
          <li key={label} className="flex items-center gap-1.5">
            <span className={`size-2 rounded-sm ${index === 0 ? 'bg-muted-foreground/55' : 'bg-primary'}`} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
      <ul className="divide-y border-y">
        {rows.map(({ id, label, first, second }) => (
          <li key={id} className="grid items-center gap-x-4 py-2 sm:grid-cols-2">
            <LinkAction onClick={() => onSelect(id)}>{label}</LinkAction>
            <div className="space-y-1.5">
              {[first, second].map((value, index) => (
                <div key={labels[index]} className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <div
                      className={`h-full ${index === 0 ? 'bg-muted-foreground/55' : 'bg-primary'}`}
                      style={{ width: `${100 * value / maximum}%` }}
                    />
                  </div>
                  <span className="min-w-8 text-right text-xs tabular-nums">
                    <span className="sr-only">{labels[index]} </span>
                    {value}{percent && '%'}
                  </span>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

const stages = ['planned', 'open', 'awarded', 'cancelled', 'unknown']

function dateOrder(date?: string | null) {
  const time = date ? Date.parse(date) : NaN
  return Number.isFinite(time) ? time : Infinity
}

export function Dependencies({ model, onInspect, preview = false }: Pick<SummaryProps, 'model' | 'onInspect'> & { preview?: boolean }) {
  const sources = new Map(model.evidenceSources.map((source) => [source.id, source]))
  if (!model.dependencies.length) {
    return <EmptyState>{model.available ? 'No delivery dependencies in this scope.' : 'Dependency data are unavailable.'}</EmptyState>
  }
  function reference(ref: EntityRef) {
    if (ref.entity === 'milestones') {
      const milestone = model.milestoneById.get(ref.id)
      if (!milestone) return ref.id
      const detail = milestone.contractId
        ? { kind: 'record' as const, entity: 'contracts' as const, id: milestone.contractId }
        : milestone.activityId
          ? { kind: 'record' as const, entity: 'activities' as const, id: milestone.activityId }
          : null
      return detail ? <LinkAction onClick={() => onInspect(detail)}>{milestone.name}</LinkAction> : milestone.name
    }
    const { entity, id } = ref
    const records = entity === 'projects' ? model.projectById
      : entity === 'activities' ? model.activityById : model.contractById
    const record = records.get(id)
    return record
      ? <LinkAction onClick={() => onInspect({ kind: 'record', entity, id })}>{record.name}</LinkAction>
      : ref.id
  }
  return (
    <div className="space-y-4">
      {(['documented', 'inferred'] as const).map((relationship) => {
        const matching = model.dependencies.filter((dependency) => dependency.relationship === relationship)
        if (preview && !matching.length) return null
        const rows = preview ? matching.slice(0, 2) : matching
        const description = relationship === 'documented' ? 'Documented dependencies' : 'Inferred dependencies'
        return (
          <section key={relationship} aria-label={description} className="space-y-2">
            <h3 className="text-sm font-medium">{description}</h3>
            {rows.length > 0 ? (
              <ul className="divide-y border-y">
                {rows.map((dependency) => (
                  <li key={dependency.id} className="space-y-1 py-2 text-sm">
                    <div className="flex flex-wrap items-center gap-x-2">
                      {reference(dependency.upstream)}
                      {dependency.downstream && <><ArrowRight aria-label="connects to" className="size-3.5" />{reference(dependency.downstream)}</>}
                    </div>
                    <p>{dependency.nature}</p>
                    {dependency.impact && <p className={descriptionClass}>Potential impact · {dependency.impact}</p>}
                    {dependency.validationStatus && <Badge variant="outline">{dependency.validationStatus}</Badge>}
                    {!preview && dependency.evidence?.map((evidence) => {
                      const source = sources.get(evidence.sourceId)
                      if (!source) return null
                      const url = safeHref(source.url)
                      const name = `${evidence.classification} · ${source.name}`
                      return (
                        <p key={`${evidence.sourceId}-${evidence.field ?? ''}`} className={descriptionClass}>
                          {url ? <a href={url} className="underline underline-offset-4">{name}</a> : name}
                        </p>
                      )
                    })}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>{model.available ? `No ${relationship} dependencies in this scope.` : 'Dependency data are unavailable.'}</EmptyState>
            )}
          </section>
        )
      })}
    </div>
  )
}

function contractHistoryPoints(model: PortfolioModel) {
  const delayedContracts = distinct(model.overdueMilestones
    .filter((milestone) => milestone.type !== 'procurement').map((milestone) => milestone.contractId)).size
  return trendMonths(model).map(({ label, current, observation }) => ({
    label,
    value: current ? delayedContracts : observation?.delayedContracts ?? null,
  }))
}

export function PortfolioSummary({ model, onInspect, onBreakdown, onStage, children }: SummaryProps) {
  const manager = model.view === 'contract_manager'
  const entity = manager ? 'contracts' : 'activities'
  const records = manager ? model.contractById : model.activityById
  const entityFor = (milestone: Milestone) => {
    if (milestone.type === 'procurement') return manager ? undefined : milestone.activityId
    return manager ? milestone.contractId : undefined
  }
  const linked = (milestone: Milestone) => model.milestoneWarning(milestone)
  const overdue = distinct(model.overdueMilestones.map(entityFor))
  const upcoming = distinct(model.upcomingMilestones.map(entityFor))
  const upcomingWithWarnings = new Set([...upcoming].filter((id) => id && model.warnedActivityIds.has(id)))
  const activeProjects = model.projects.filter(({ status }) => status.trim().toLowerCase() === 'active')
  const missing = new Set(model.response.missingMetrics)

  const recordsTab = (selection?: string, targetEntity: BreakdownSelection['entity'] = entity): BreakdownSelection =>
    ({ tab: 'projects', entity: targetEntity, selection })
  const health: Indicator[] = manager ? [
    { Icon: ScrollText, label: 'Contracts monitored', description: 'Contracts in this scope', value: model.contracts.length, target: recordsTab() },
    { Icon: Clock3, alert: true, label: 'Delayed contracts', description: 'Contracts with an overdue milestone', value: overdue.size, target: recordsTab('delayed') },
    { Icon: GitBranch, label: 'Contracts changed', description: 'Contracts with a recorded amendment', value: missing.has('amendments') ? null : distinct(model.amendments.map(({ contractId }) => contractId)).size, target: recordsTab('amendments') },
    { Icon: CalendarDays, label: 'Upcoming contract milestones', description: 'Contracts with a milestone due in 30 days', value: upcoming.size, target: recordsTab('upcoming') },
  ] : [
    { Icon: FolderKanban, label: 'Active projects', description: 'Active projects in this scope', value: activeProjects.length, target: recordsTab('active-projects', 'projects') },
    { Icon: Clock3, alert: true, label: 'Delayed activities', description: 'Activities with an overdue milestone', value: overdue.size, target: recordsTab('delayed') },
    { Icon: CalendarDays, label: 'Upcoming milestones', description: 'Activities with a milestone due in 30 days', value: upcoming.size, target: recordsTab('upcoming') },
    { Icon: ShieldAlert, alert: true, label: 'Upcoming milestones with signals', description: 'Activities due in 30 days with an active warning', value: upcomingWithWarnings.size, target: recordsTab('warned-upcoming') },
  ]

  const upcomingItems = [...model.upcomingMilestones].sort((a, b) =>
    Number(linked(b)) - Number(linked(a)) || dateOrder(a.plannedDate) - dateOrder(b.plannedDate))
    .flatMap((milestone) => {
      const id = entityFor(milestone)
      return id ? [{ milestone, id }] : []
    }).slice(0, 3)
  const allStages = [...new Set([...stages, ...model.activities.flatMap(({ stage }) => stage ? [stage] : [])])]
  const readiness = allStages.map((stage) => ({
    id: stage,
    label: stage.charAt(0).toUpperCase() + stage.slice(1),
    first: model.activities.filter((activity) => activity.stage === stage && upcoming.has(activity.id)).length,
    second: model.activities.filter((activity) => activity.stage === stage && upcomingWithWarnings.has(activity.id)).length,
  }))
  const progress = model.contracts.flatMap((contract) => {
    const { plannedProgress: first, actualProgress: second } = contract
    return first != null && second != null && contract.progressReportingDate
      ? [{ id: contract.id, label: contract.name, first, second }]
      : []
  }).sort((a, b) => Math.abs(b.first - b.second) - Math.abs(a.first - a.second)).slice(0, 4)
  const riskActions = <>
    <LinkAction onClick={() => onInspect({ kind: 'risk-dimensions' })}>Risk dimensions</LinkAction>
    <LinkAction onClick={() => onInspect({ kind: 'risk-hub' })} arrow>Risk Hub</LinkAction>
  </>

  return (
    <>
      <Health model={model} indicators={health} onSelect={onBreakdown} />
      {children}
      <div className={dashboard.cards}>
        <Panel
          Icon={CalendarDays}
          title={manager ? 'Upcoming contractual obligations' : 'Upcoming project milestones'}
          description="Next 30 days"
          actions={<LinkAction onClick={() => onInspect({ kind: 'upcoming' })} label="View all upcoming items" arrow>View all</LinkAction>}
        >
          {upcomingItems.length ? (
            <ul className="divide-y">
              {upcomingItems.map(({ milestone, id }) => (
                  <li key={milestone.id} className="flex items-start gap-2 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-medium">{milestone.name}</p>
                      <p>{[records.get(id)?.name, model.projectFor(entity, id)?.name].filter(Boolean).join(' · ')}</p>
                      <p className={descriptionClass}>
                        {[`Due ${formatDate(milestone.plannedDate)}`, milestone.status, linked(milestone) ? 'Active warning linked' : 'No active warning linked'].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <Button type="button" size="sm" variant="outline" onClick={() => onInspect({ kind: 'upcoming', id })}
                      aria-label={`Inspect ${milestone.name}`}>Inspect <ArrowRight aria-hidden="true" /></Button>
                  </li>
              ))}
            </ul>
          ) : <EmptyState>{model.available ? 'No milestones due in the next 30 days.' : 'Milestone records are unavailable.'}</EmptyState>}
        </Panel>
        {manager ? (
          <Panel Icon={ChartNoAxesCombined} title="Planned vs. actual contract progress" actions={riskActions}>
            {progress.length ? (
              <Comparisons rows={progress} labels={['Planned progress', 'Actual progress']} percent
                onSelect={(id) => onInspect({ kind: 'record', entity: 'contracts', id })} />
            ) : <EmptyState>No comparable physical progress data are available.</EmptyState>}
          </Panel>
        ) : (
          <Panel Icon={ChartNoAxesCombined} title="Package readiness by stage" actions={riskActions}>
            {model.available && model.activities.length ? (
              <>
                <Comparisons rows={readiness} labels={['Activities with upcoming milestones', 'With active warnings']} onSelect={onStage} />
                <p className={`mt-3 ${descriptionClass}`}>Use linked warnings to check readiness.</p>
              </>
            ) : <EmptyState>{model.available ? 'No procurement activities in this scope.' : 'Procurement activity records are unavailable.'}</EmptyState>}
          </Panel>
        )}
        <Panel Icon={GitBranch} title={manager ? 'Contract delay trend' : 'Potential delivery dependencies'}
          actions={manager
            ? <LinkAction onClick={() => onBreakdown({ tab: 'trends' })} arrow>See trends</LinkAction>
            : <LinkAction onClick={() => onInspect({ kind: 'dependencies' })} arrow>View all</LinkAction>}>
          {manager ? (
            <div className="space-y-2">
              <p className={descriptionClass}>Contracts with overdue milestones over six months</p>
              <TrendChart points={contractHistoryPoints(model)} filtered={Object.values(model.filters).some(Boolean)} />
              <LinkAction onClick={() => onInspect({ kind: 'trend-evidence' })}>Indicator definition and coverage</LinkAction>
            </div>
          ) : <Dependencies model={model} onInspect={onInspect} preview />}
        </Panel>
      </div>
    </>
  )
}
