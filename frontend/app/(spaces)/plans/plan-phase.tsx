"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { hasReached, planSchema, planSteps, type Plan, type PlanStep } from "@/app/workspace/planning/plan-data";
import { planPath, updatePlan, usePlanData, type PlanChange, type SavePlan } from "@/app/workspace/planning/use-plans";
import type { GuideStep } from "../shared/guide";
import styles from "../shared/spaces.module.css";
import { BackLink, Pending } from "../shared/ui";
import { PhaseLine } from "./phase-ribbon";
import { firstOpen, phases, planUrl } from "./phases";
import { PlanHead } from "./plan-head";
import { Guidance } from "./plan-tools";
import { DecidePhase } from "./steps/decide";
import { DraftPhase } from "./steps/draft";
import { ReviewPhase } from "./steps/review";
import { UnderstandPhase } from "./steps/understand";

export type PhaseProps = {
  plan: Plan;
  /** The plan can be read but not changed. */
  locked: boolean;
  save: SavePlan;
  /** Loads the plan again. */
  reload: () => void;
  /** Moves the plan to the next phase when it is not there yet, then shows the four phases. */
  complete: () => Promise<void>;
};

const forms: Record<PlanStep, (props: PhaseProps) => ReactNode> = { understand: UnderstandPhase, decide: DecidePhase, draft: DraftPhase, review: ReviewPhase };

/** One phase of a plan, as a guided form. */
export function PlanPhase({ planId, phase }: { planId: string; phase: PlanStep }) {
  const router = useRouter();
  const { data: plan, etag, error, retry, replace } = usePlanData(planPath(planId), planSchema);
  const back = { href: planUrl(planId), label: "The four phases" };

  const save = useCallback(async (change: PlanChange) => {
    const next = await updatePlan(planId, change, etag);
    replace(next.data, next.etag);
    return next.data;
  }, [planId, etag, replace]);

  if (!plan) return <><BackLink {...back} /><Pending what="the plan" error={error} retry={retry} /></>;
  const locked = plan.status !== "in_progress";
  const following = planSteps[planSteps.indexOf(phase) + 1];
  async function complete() {
    if (plan && !locked && following && !hasReached(plan, following)) await save({ step: following });
    router.push(planUrl(planId));
  }
  const Form = forms[phase];
  return (
    <div className={styles.stack}>
      <PlanHead plan={plan} back={back} />
      <PhaseLine plan={plan} current={phase} />
      {locked ? null : <Guidance planId={plan.id} step={phase} />}
      <Form plan={plan} locked={locked} save={save} reload={retry} complete={complete} />
    </div>
  );
}

type Known = Partial<Record<string, Partial<GuideStep>>>;

/** The steps of a phase, and moving between them. The address holds the step, so the browser's Back works. */
export function usePhaseSteps(phase: PlanStep, plan: Plan, known: Known) {
  const router = useRouter();
  const pathname = usePathname();
  const requested = useSearchParams().get("step");
  const names = phases.find(({ id }) => id === phase)!.steps;
  const passed = plan.status === "signed" || planSteps.indexOf(plan.step) > planSteps.indexOf(phase);
  const at = names.findIndex(({ id }) => id === requested);
  // A step with nothing to fill in is done once the person has gone past it.
  const steps: GuideStep[] = names.map(({ id, name }, index) => ({ id, name, done: passed || index < at, ...known[id] }));
  // Kept from the first look, so the page does not jump ahead when a step is marked as done.
  const [first] = useState(() => firstOpen(steps));
  const current = at < 0 ? first : names[at].id;
  const index = names.findIndex(({ id }) => id === current);
  const go = (id: string) => router.push(`${pathname}?step=${id}`, { scroll: false });
  return {
    steps, current, go, moved: !!requested,
    back: index > 0 ? () => go(names[index - 1].id) : undefined,
    forward: () => go(names[index + 1].id),
  };
}
