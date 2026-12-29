"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { formatDate } from "@/app/workspace/monitoring/monitoring-data";
import { TimelineResult } from "@/app/workspace/planning/timeline-result";
import { canShowRange, methodLabel, methodsSchema, monthsLabel, riskLabels, timelineSchema, whyMissing } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { planPath, usePlanData } from "@/app/workspace/planning/use-plans";
import { at, runsSchema, useContract } from "../../shared/contract";
import { tenderRecordsSchema, timesByMethod } from "@/app/workspace/planning/tender-times";
import { TenderSimulation } from "../../sandbox/tender-simulation";
import { Choices, Field, FieldError, Guide, StepForm } from "../../shared/guide";
import styles from "../../shared/spaces.module.css";
import { Pending } from "../../shared/ui";
import { usePhaseSteps, type PhaseProps } from "../plan-phase";

const Why = dynamic(() => import("../../shared/why").then((module) => module.Why));
type StepProps = PhaseProps & { moved: boolean; onBack?: () => void; onNext: () => void | Promise<void> };

/** Phase 2: the method, the target date and, if wanted, a test of the plan. */
export function DecidePhase(props: PhaseProps) {
  const { plan, complete } = props;
  const runs = useContract(`scenarios?plan_id=${at(plan.id)}`, runsSchema);
  const last = runs.data?.items[0];
  const { steps, current, go, moved, back, forward } = usePhaseSteps("decide", plan, {
    method: { done: !!plan.method, answer: plan.method ? methodLabel(plan.method) : undefined },
    timeline: { done: !!plan.target_date, answer: plan.target_date ? formatDate(plan.target_date) : undefined },
    test: { done: !!last, optional: true, answer: last?.name },
  });
  const step = { ...props, moved, onBack: back };
  return (
    <Guide title="Decide" steps={steps} current={current} onStep={go}>
      {current === "method" ? <Method key="method" {...step} onNext={forward} /> : null}
      {current === "timeline" ? <Timeline key="timeline" {...step} onNext={forward} /> : null}
      {current === "test" ? <StepForm key="test" moved={moved} title="Do you want to test this plan?" intro="Play past tenders against your target date, with another method or start date. This step is optional, and a test never changes your plan." next="Finish Decide" onBack={back} onNext={async () => {
        if (!props.locked && !plan.method) { go("method"); return; }
        if (!props.locked && !plan.target_date) { go("timeline"); return; }
        await complete();
      }}>
        <TenderSimulation plan={plan} />
        {runs.data?.items.length ? <ul className={styles.lines} aria-label="Saved runs">{runs.data.items.map((run) => <li key={run.id} className={styles.rowApart}>
            <span><Link className={styles.link} href={`/sandbox/${at(run.id)}`}>{run.name}</Link>{run.after ? <span className={`${styles.muted} block`}>{monthsLabel(run.after.duration)} after the change</span> : null}</span>
            {run.after ? <StatusBadge tone={run.after.delay_risk}>{riskLabels[run.after.delay_risk]} delay risk</StatusBadge> : null}
          </li>)}</ul> : null}
      </StepForm> : null}
    </Guide>
  );
}

function Method({ plan, locked, save, moved, onNext }: StepProps) {
  const { data, error, retry } = usePlanData(planPath(plan.id, "methods"), methodsSchema);
  const [picked, setPicked] = useState(plan.method ?? "");
  return (
    <StepForm moved={moved} title="Which procurement method will you use?" onNext={async () => {
      if (!locked) {
        if (!picked) throw new FieldError("plan-method", "Choose a method.");
        if (picked !== plan.method) await save({ method: picked });
      }
      return onNext();
    }}>
      {!data ? <Pending what="methods" error={error} retry={retry} /> : <>
        <Choices id="plan-method" legend="Procurement method" hideLegend disabled={locked} value={picked ? [picked] : []} onChange={([method]) => setPicked(method)}
          options={data.options.map(({ method, summary, suggested }) => ({ value: method, label: methodLabel(method), detail: summary, note: suggested ? <StatusBadge tone="suggested">Suggested</StatusBadge> : undefined }))} />
        {data.options.length ? null : <p className={styles.muted}>{whyMissing(data, "options") ?? "No methods were found for this country."}</p>}
        {data.claim_id ? <div><Why claimId={data.claim_id} subject="suggestion" /></div> : null}
      </>}
    </StepForm>
  );
}

function Timeline({ plan, locked, save, moved, onBack, onNext }: StepProps) {
  // The method and the target date change the result, so each saved change loads it again.
  const { data, error, retry } = usePlanData(planPath(plan.id, "timeline"), timelineSchema, `${plan.method}|${plan.target_date}`);
  const records = useContract(`geospatial?country=${at(plan.country)}`, tenderRecordsSchema);
  const tenders = timesByMethod(records.data?.packages ?? []).reduce((total, item) => (!plan.method || item.method === plan.method ? total + item.tenders.length : total), 0);
  const [date, setDate] = useState(plan.target_date ?? "");
  const unsaved = date !== (plan.target_date ?? "");
  return (
    <StepForm moved={moved} title="When should the contract be signed?" intro="PRISM compares your date with similar projects." next={unsaved ? "Save and compare" : "Continue"} onBack={onBack} onNext={async () => {
      if (locked) return onNext();
      if (!date) throw new FieldError("plan-date", "Enter a target date.");
      // The comparison is the point of this step, so a new date shows it before the next step opens.
      if (unsaved) await save({ target_date: date });
      else await onNext();
    }}>
      <Field id="plan-date" label="Target date">{(props) => <input {...props} type="date" className="max-w-56" readOnly={locked} value={date} onChange={(event) => setDate(event.target.value)} />}</Field>
      {!plan.target_date ? null : !data ? <Pending what="the comparison" error={error} retry={retry} />
        : <div aria-live="polite">{unsaved ? <p className={styles.muted}>The comparison below uses the saved date.</p> : null}<TimelineResult timeline={data} tenders={tenders} />{canShowRange(data, tenders) && data.claim_id ? <Why claimId={data.claim_id} subject="range" /> : null}</div>}
    </StepForm>
  );
}
