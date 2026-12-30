"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { planSchema } from "@/app/workspace/planning/plan-data";
import { planPath, usePlanData } from "@/app/workspace/planning/use-plans";
import styles from "../shared/spaces.module.css";
import { BackLink, Card, Pending } from "../shared/ui";
import { PhaseRibbon } from "./phase-ribbon";
import { phases, planUrl } from "./phases";
import { LinkedItems } from "./linked-items";
import { PlanHead } from "./plan-head";
import { PlanRisk } from "./plan-risk";
import { PlanTools } from "./plan-tools";
import own from "./plans.module.css";

const back = { href: "/plans", label: "All plans" };

/** A plan at a glance: its four phases, and what comes next. */
export function PlanOverview({ planId }: { planId: string }) {
  const { data: plan, error, retry } = usePlanData(planPath(planId), planSchema);
  if (!plan) return <><BackLink {...back} /><Pending what="the plan" error={error} retry={retry} /></>;
  const phase = phases.find(({ id }) => id === plan.step) ?? phases[0];
  const signed = plan.status === "signed";
  const read = plan.status !== "in_progress";
  return (
    <div className={styles.stack}>
      <div><PlanHead plan={plan} back={back} /><PlanTools plan={plan} /></div>
      <PhaseRibbon plan={plan} />
      <section className={`${styles.card} ${own.nextUp}`} aria-labelledby="next-up">
        <div>
          <h2 id="next-up">{signed ? "This plan is signed" : read ? "This plan is in review" : `Next: ${phase.label}`}</h2>
          {signed ? <p className={styles.muted}>The brief holds the key dates, the text and the signatures.</p>
            : <ol>{phase.steps.map(({ id, name }, index) => <li key={id}>{index + 1}. {name}</li>)}</ol>}
        </div>
        <Button asChild><Link href={signed ? planUrl(plan.id, "brief") : planUrl(plan.id, phase.id)}>{signed ? "Open signed brief" : read ? "Open review" : `Continue with ${phase.label}`}<ArrowRight aria-hidden="true" /></Link></Button>
      </section>
      <div id="risk" className="scroll-mt-24"><Card title="Risk"><PlanRisk plan={plan} /></Card></div>
      <LinkedItems planId={plan.id} />
    </div>
  );
}
