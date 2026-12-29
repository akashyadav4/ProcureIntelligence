import { Lock } from "lucide-react";
import Link from "next/link";
import { countryName } from "@/app/workspace/monitoring/monitoring-data";
import { codeLabel, planningUrl, riskLabels, statusLabels, type Plan } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { useSavedProjects } from "@/app/workspace/use-saved-projects";
import styles from "../shared/spaces.module.css";
import { BackLink, DateText } from "../shared/ui";

export function PlanHead({ plan, back }: { plan: Plan; back: { href: string; label: string } }) {
  const savedId = useSavedProjects().get(plan.project_id ?? "");
  return (
    <header>
      <BackLink {...back} />
      <h1 className="text-[1.75rem]/9 font-semibold">{plan.name}</h1>
      <div className={styles.facts}>
        <span className="mono">{plan.id}</span>
        <StatusBadge tone={plan.status}>{statusLabels[plan.status]}</StatusBadge>
        {plan.delay_risk ? <StatusBadge tone={plan.delay_risk}>{riskLabels[plan.delay_risk]} delay risk</StatusBadge> : null}
        {plan.project_id ? <span>Project: {savedId ? <Link className={styles.link} href={planningUrl(savedId)}>{plan.project_id}</Link> : plan.project_id}</span> : null}
        <span>{countryName(plan.country)}, {codeLabel(plan.sector)}</span>
        <span>Target date: <DateText value={plan.target_date} none="not set" /></span>
        <span>Owner: {plan.owner.name}</span>
      </div>
      {plan.status === "in_progress" ? null : <p className={`${styles.notice} mt-4`}><Lock size={16} aria-hidden="true" />This plan is {statusLabels[plan.status].toLowerCase()}, so you can read it but not change it.</p>}
    </header>
  );
}
