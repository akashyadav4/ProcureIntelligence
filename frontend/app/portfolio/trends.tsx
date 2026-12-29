import type { PortfolioModel } from "./model"
import { EmptyState } from "./shared"

const monthLabel = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" })

export function trendMonths(model: PortfolioModel) {
  const history = [...model.history].sort((a, b) => a.date.localeCompare(b.date))
  if (!history.length) return []
  const reportingDate = model.context.reportingDate
  const last = reportingDate ?? history.at(-1)?.date
  if (!last) return []
  const end = new Date(last)
  if (!Number.isFinite(end.valueOf())) return []

  const historyByMonth = new Map(history.map((point) => [point.date.slice(0, 7), point]))
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 5 + index, 1))
    const point = historyByMonth.get(date.toISOString().slice(0, 7))
    return {
      label: monthLabel.format(date),
      current: index === 5 && Boolean(reportingDate && model.available),
      observation: point?.coverage.status === "missing" ? undefined : point,
    }
  })
}

export function TrendChart({ points, unit = '', filtered }: { points: { label: string; value: number | null }[]; unit?: string; filtered?: boolean }) {
  if (filtered) return <EmptyState>Clear the filters to see trends for this scope.</EmptyState>
  if (!points.some(({ value }) => value !== null)) {
    return <EmptyState>No historical data are available.</EmptyState>
  }

  const maximum = Math.max(1, ...points.map(({ value }) => value ?? 0))
  const coordinates = points.map(({ value }, index) => ({
    x: 35 + 59 * index,
    y: value === null ? null : 102 - 74 * value / maximum,
  }))

  return (
    <svg className="w-full" viewBox="0 0 365 126" role="img" aria-label={
      points.map(({ label, value }) => `${label}, ${value === null ? 'data unavailable' : `${value}${unit}`}`).join('. ')
    }>
      {[28, 65, 102].map((y) => <line key={y} className="stroke-border" x1={16} y1={y} x2={349} y2={y} />)}
      {points.map(({ label, value }, index) => {
        const { x, y } = coordinates[index]
        const previous = coordinates[index - 1]
        return (
          <g key={label}>
            {y !== null && previous?.y != null && (
              <line className="stroke-primary" x1={previous.x} y1={previous.y} x2={x} y2={y} strokeWidth={2} />
            )}
            {y !== null && <circle className="fill-primary" cx={x} cy={y} r={3} />}
            <text className="fill-muted-foreground text-[10px]" x={x} y={y === null ? 94 : y - 8} textAnchor="middle">{value === null ? '—' : `${value}${unit}`}</text>
            <text className="fill-muted-foreground text-[10px]" x={x} y={119} textAnchor="middle">{label}</text>
          </g>
        )
      })}
    </svg>
  )
}

