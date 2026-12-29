"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { riskLabels, type Plan } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { at, riskSchema, risksSchema, useContract, whyMissing } from "../shared/contract";
import { countLevels, levels } from "../shared/risk-causes";
import styles from "../shared/spaces.module.css";
import { Pending } from "../shared/ui";

const Why = dynamic(() => import("../shared/why").then((module) => module.Why));
const parts: Record<string, string> = { delay: "Delay", failed_tender: "Failed tender", re_bid: "Repeat tender" };

/** The risk score of a plan, and how many risks the records show for its project. */
export function PlanRisk({ plan }: { plan: Pick<Plan, "id" | "project_id"> }) {
  const score = useContract(`workspace/plans/${at(plan.id)}/risks`, riskSchema);
  const records = useContract(plan.project_id ? `risk?project_id=${at(plan.project_id)}` : null, risksSchema);
  const project = records.data?.items.find(({ loaded }) => loaded);
  if (!score.data) return <Pending what="the risk of this plan" error={score.error} retry={score.retry} />;
  const { overall, parts: scores, claim_id } = score.data;
  const counts = project && countLevels(project.warnings);
  return <div className="grid gap-4">
    {overall ? <div className={styles.row}><StatusBadge tone={overall}>{riskLabels[overall]} risk overall</StatusBadge>{claim_id ? <Why claimId={claim_id} subject="score" /> : null}</div>
      : <p>This plan is not assessed yet. {whyMissing(score.data, "overall")}</p>}
    {scores.length ? <ul className={styles.lines}>{scores.map(({ kind, level }) => <li key={kind} className={styles.rowApart}><span>{parts[kind] ?? kind}</span><StatusBadge tone={level}>{riskLabels[level]}</StatusBadge></li>)}</ul> : null}
    {project && counts ? <div>
      <p className={`${styles.muted} mb-2`}>Risks in the records of {project.name}, not only this plan</p>
      <div className={styles.row}>{levels.map((level) => <Link key={level} href={`/my-workspace/risk?level=${level}`}><StatusBadge tone={level}>{counts[level]} {riskLabels[level].toLowerCase()}</StatusBadge></Link>)}</div>
    </div> : null}
  </div>;
}
