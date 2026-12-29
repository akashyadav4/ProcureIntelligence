"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { Button } from "@/components/ui/button";
import { countryName } from "@/app/workspace/monitoring/monitoring-data";
import { planListSchema, planSteps, riskLabels, statusLabels, stepLabels, type PlanSummary } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { usePlanData } from "@/app/workspace/planning/use-plans";
import styles from "../shared/spaces.module.css";
import { DataTable, DateText, PageHead, Pending } from "../shared/ui";
import { planUrl } from "./phases";

const views = [["all", "All plans"], ["mine", "Mine"], ["shared", "Shared with me"]] as const;

export function Plans() {
  const [view, setView] = useState<(typeof views)[number][0]>("all");
  const [status, setStatus] = useState("");
  const [words, setWords] = useState("");
  const q = useDeferredValue(words.trim());
  const query = new URLSearchParams({ view, limit: "100", ...(status && { status }), ...(q && { q }) });
  const { data, error, retry } = usePlanData(`/plans?${query}`, planListSchema);

  return <>
    <PageHead title="Procurement plans" intro="Each plan has four phases: Understand, Decide, Draft, and Review and sign.">
      <Button asChild><Link href="/plans/new"><Plus aria-hidden="true" />Start a plan</Link></Button>
    </PageHead>
    <section className={styles.card} aria-label="Plans">
      <div className={styles.rowApart}>
        <div className={styles.chips} role="group" aria-label="Whose plans">
          {views.map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}
        </div>
        <div className={styles.row}>
          <input type="search" className="w-56!" aria-label="Search plans" placeholder="Search plans" value={words} onChange={(event) => setWords(event.target.value)} />
          <select className="w-auto!" aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Any status</option>
            {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
      </div>
      <div className="mt-4">
        {!data ? <Pending what="plans" error={error} retry={retry} />
          : data.items.length ? <DataTable<PlanSummary> caption="Procurement plans" rows={data.items} rowKey={({ id }) => id} columns={[
            { label: "Plan", cell: (plan) => <><Link href={planUrl(plan.id)}>{plan.name}</Link><small className="mono">{plan.id}</small></> },
            { label: "Country", cell: (plan) => countryName(plan.country) },
            { label: "Phase", cell: (plan) => `${planSteps.indexOf(plan.step) + 1} of 4: ${stepLabels[plan.step]}` },
            { label: "Status", cell: (plan) => <StatusBadge tone={plan.status}>{statusLabels[plan.status]}</StatusBadge> },
            { label: "Delay risk", cell: (plan) => plan.delay_risk ? <StatusBadge tone={plan.delay_risk}>{riskLabels[plan.delay_risk]}</StatusBadge> : <span className={styles.muted}>Not assessed</span> },
            { label: "Target date", cell: (plan) => <DateText value={plan.target_date} /> },
            { label: "Owner", cell: (plan) => plan.owner.name },
          ]} />
          : <p role="status" className={styles.muted}>No plans match. Clear a filter or start a plan.</p>}
      </div>
    </section>
  </>;
}
