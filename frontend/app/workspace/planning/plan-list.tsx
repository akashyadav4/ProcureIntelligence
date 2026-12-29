"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { planUrl } from "@/app/(spaces)/plans/phases";
import { Button } from "@/components/ui/button";
import { formatDate } from "../monitoring/monitoring-data";
import { MonitoringState } from "../monitoring/monitoring-detail";
import { planListSchema, planSteps, riskLabels, statusLabels, stepLabels } from "./plan-data";
import { PlanningEmpty, type PlanningProject } from "./planning-empty";
import { StatusBadge } from "./status-badge";
import styles from "./planning.module.css";
import { usePlanData } from "./use-plans";

const views = [["all", "All plans"], ["mine", "Mine"], ["shared", "Shared with me"]] as const;

export function PlanList({ project }: { project: PlanningProject }) {
  const [view, setView] = useState<(typeof views)[number][0]>("all");
  const [status, setStatus] = useState("");
  const query = new URLSearchParams({ project_id: project.reference, view, limit: "100", ...(status && { status }) });
  const { data, error, retry } = usePlanData(`/plans?${query}`, planListSchema);
  const filtered = view !== "all" || !!status;

  return <section className="procurement-section" aria-labelledby="planning-title">
    <div className="workspace-toolbar">
      <div>
        <h2 id="planning-title">Planning</h2>
        <p className="procurement-description">Prepare a procurement plan in four phases.</p>
      </div>
      <Button asChild><Link href={`/plans/new?project=${encodeURIComponent(project.reference)}`}><Plus aria-hidden="true" /> Start a plan</Link></Button>
    </div>
    <div className="workspace-ledger">
      <div className="workspace-filters" role="group" aria-label="Filter plans">
        {views.map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}
        <label className="project-sort workspace-stage-filter">Status
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Any status</option>
            {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      </div>
      {!data ? <div className={styles.state}><MonitoringState resource="plans" error={error?.message} retry={retry} /></div>
        : data.items.length > 0 ? <>
          <div className={styles.tableScroll}>
            <table className={styles.plans} role="table">
              <caption className="sr-only">Plans for {project.name}</caption>
              <thead role="rowgroup"><tr role="row">
                {["Plan", "Phase", "Status", "Delay risk", "Target date", "Owner"].map((label) => <th key={label} role="columnheader" scope="col">{label}</th>)}
              </tr></thead>
              <tbody role="rowgroup">{data.items.map((plan) => <tr key={plan.id} role="row">
                <th role="rowheader" scope="row">
                  <Link href={planUrl(plan.id)}>{plan.name}</Link>
                  <small><span className="mono">{plan.id}</span> · Updated {formatDate(plan.updated_at)}</small>
                </th>
                <td role="cell" data-label="Phase">{planSteps.indexOf(plan.step) + 1} of 4: {stepLabels[plan.step]}</td>
                <td role="cell" data-label="Status"><StatusBadge tone={plan.status}>{statusLabels[plan.status]}</StatusBadge></td>
                <td role="cell" data-label="Delay risk">{plan.delay_risk ? <StatusBadge tone={plan.delay_risk}>{riskLabels[plan.delay_risk]}</StatusBadge> : <span className="package-value-empty">Not assessed</span>}</td>
                <td role="cell" data-label="Target date">{plan.target_date ? <time dateTime={plan.target_date}>{formatDate(plan.target_date)}</time> : <span className="package-value-empty">Not set</span>}</td>
                <td role="cell" data-label="Owner">{plan.owner.name}{plan.shared && <small>Shared</small>}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <p className={styles.count} role="status">{data.next_cursor ? `Showing the first ${data.items.length} plans.` : `Showing ${data.items.length} ${data.items.length === 1 ? "plan" : "plans"}.`}</p>
        </>
        : filtered ? <p className="workspace-filter-empty" role="status">No plans match these filters.</p>
        : <PlanningEmpty title="No plans yet">Start a plan to see lessons, market prices and methods for this project.</PlanningEmpty>}
    </div>
  </section>;
}
