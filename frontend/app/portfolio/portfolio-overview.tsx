"use client"

import { BriefcaseBusiness, FileText, Users } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { z } from "zod"
import { PageHead, Pending } from "@/app/(spaces)/shared/ui"
import styles from "@/app/(spaces)/shared/spaces.module.css"
import { Button } from "@/components/ui/button"
import { SectionMenu } from "@/app/workspace/navigation/workspace-menu"
import { useApi } from "@/lib/api-client"
import { cn } from "@/lib/utils"
import { PortfolioBreakdown } from "./breakdown"
import { VIEWS } from "./definitions"
import { PortfolioDetails } from "./details"
import { getPortfolioModel } from "./model"
import { PortfolioSummary } from "./summary"
import type { BreakdownSelection, Detail, PortfolioResponse, View } from "./types"
import { PortfolioWidgets } from "./widgets"
import portfolio from "./portfolio.module.css"

const portfolioReply = z.custom<PortfolioResponse>((value) =>
  value != null && typeof value === "object" && "context" in value && "coverage" in value,
)
const views = [
  { id: "ttl", path: VIEWS.ttl.path, label: "Task Team Leader", Icon: Users },
  { id: "contract_manager", path: VIEWS.contract_manager.path, label: "Contract manager", Icon: BriefcaseBusiness },
] as const

export function PortfolioOverview({ view }: { view: View }) {
  const role = VIEWS[view]
  const [selection, setSelection] = useState<BreakdownSelection>({ tab: "signals", entity: role.entity })
  const [detail, setDetail] = useState<Detail | null>(null)
  const breakdownRef = useRef<HTMLDivElement>(null)
  const scrollToBreakdown = useRef(false)

  const { data, error, retry } = useApi(`/api/portfolio?view=${view}&scope=all`, portfolioReply)
  const model = useMemo(() => data && getPortfolioModel(data, {
    view, scope: "all", period: data.context.comparisonPeriod, filters: {},
  }), [data, view])

  useEffect(() => {
    if (!model || detail || !scrollToBreakdown.current) return
    const frame = requestAnimationFrame(() => {
      scrollToBreakdown.current = false
      breakdownRef.current?.focus({ preventScroll: true })
      breakdownRef.current?.scrollIntoView({ block: "start" })
    })
    return () => cancelAnimationFrame(frame)
  }, [model, selection, detail])

  function selectBreakdown(next: BreakdownSelection) {
    scrollToBreakdown.current = true
    setDetail(null)
    setSelection(next)
  }

  function drillIntoFilter(key: "stage" | "region" | "country", value: string) {
    selectBreakdown({ tab: "projects", entity: key === "stage" ? "activities" : "projects", recordFilter: { key, value } })
  }

  return (
    <div className={styles.frame}>
      <SectionMenu name="portfolio" title="Portfolio" links={views.map(({ id, ...link }) => ({ ...link, current: id === view ? "page" : undefined }))} />
      <main id="main" className={cn(styles.main, portfolio.main, "portfolio-surface")} tabIndex={-1}>
        <PageHead title={view === "ttl" ? "Project portfolio" : "Contract portfolio"} intro={role.description}>
          {model && (
            <Button type="button" variant="outline" onClick={() => setDetail({ kind: "coverage" })}>
              <FileText aria-hidden="true" /> Data coverage &amp; sources
            </Button>
          )}
        </PageHead>

        <div className={portfolio.stack}>
          {!model ? <Pending what="portfolio" error={error} retry={retry} /> : (
            <>
              <PortfolioSummary model={model} onInspect={setDetail} onBreakdown={selectBreakdown} onStage={(stage) => drillIntoFilter("stage", stage)}>
                <div id="portfolio-signals" ref={breakdownRef} tabIndex={-1} aria-label="Portfolio breakdown" className="min-w-0 scroll-mt-20">
                  <PortfolioBreakdown model={model} selection={selection} onSelection={setSelection}
                    onInspect={setDetail} onGroup={drillIntoFilter} />
                </div>
              </PortfolioSummary>
              <PortfolioWidgets model={model} onInspect={setDetail} />
              <PortfolioDetails model={model} detail={detail} onInspect={setDetail} onClose={() => setDetail(null)}
                onBreakdown={selectBreakdown} onGroup={drillIntoFilter} />
            </>
          )}
        </div>
      </main>
    </div>
  )
}
