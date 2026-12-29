"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { planListSchema, planSchema, riskLabels, type PlanSummary } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { planPath, usePlanData } from "@/app/workspace/planning/use-plans";
import { at, runOptionsSchema, runSchema, runsSchema, send, useContract } from "../shared/contract";
import { Choices, Field, FieldError, Guide, StepForm, type GuideStep } from "../shared/guide";
import styles from "../shared/spaces.module.css";
import { Card, DataTable, DateText, PageHead, Pending } from "../shared/ui";
import { planUrl } from "../plans/phases";
import { TenderSimulation } from "./tender-simulation";

type RunOptions = z.infer<typeof runOptionsSchema>;

/** What happens to a plan if something changes. A test never changes the plan. */
export function Sandbox() {
  const wanted = useSearchParams().get("plan") ?? "";
  const plans = usePlanData("/plans?limit=100", planListSchema);
  const options = useContract("scenario-options", runOptionsSchema);
  const runs = useContract("scenarios", runsSchema);
  const nameOf = (id: string) => plans.data?.items.find((item) => item.id === id)?.name ?? id;
  const [picked, setPicked] = useState("");
  const list = plans.data?.items ?? [];
  const plan = [picked, wanted].find((id) => list.some((item) => item.id === id)) ?? list[0]?.id;
  return <>
    <PageHead title="Simulation sandbox" intro="Play past tenders against a plan's dates, with another method or start date. Your plan stays the same." />
    <div className={styles.stack}>
      {!plans.data ? <Pending what="plans" error={plans.error} retry={plans.retry} />
        : !plan ? <Card title="No saved plan to simulate"><p className={styles.muted}>A simulation needs a saved plan, and new plans are off for now. The plan analysis shows how the published plans went.</p><div className="mt-4"><Button asChild variant="outline"><Link href="/plans">See the plan analysis</Link></Button></div></Card>
        : <Card title="How past tenders went"><div className={styles.stack}>
          <Field id="sim-plan" label="Plan">{(props) => <select {...props} className="max-w-[40rem]" value={plan} onChange={(event) => setPicked(event.target.value)}>{list.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select>}</Field>
          <Tested key={plan} id={plan} />
        </div></Card>}
      {options.data && plan ? <NewRun key={`run-${plan}`} options={options.data} plans={list} first={plan} />
        : options.error ? <Card title="Price and weather tests"><Pending what="the choices" error={options.error} retry={options.retry} /></Card> : null}
      {runs.data ? <Card title="Saved runs">
        {runs.data.items.length ? <DataTable caption="Saved runs" rows={runs.data.items} rowKey={({ id }) => id} columns={[
          { label: "Run", cell: ({ id, name }) => <><Link href={`/sandbox/${at(id)}`}>{name}</Link><small className="mono">{id}</small></> },
          { label: "Plan", cell: ({ plan_id }) => <Link href={planUrl(plan_id)}>{nameOf(plan_id)}</Link> },
          { label: "Delay risk after", cell: ({ after }) => (after ? <StatusBadge tone={after.delay_risk}>{riskLabels[after.delay_risk]}</StatusBadge> : <span className={styles.muted}>Not ready</span>) },
          { label: "Date", cell: ({ created_at }) => <DateText value={created_at} /> },
        ]} /> : <p className={styles.muted}>No runs yet.</p>}
      </Card> : null}
    </div>
  </>;
}

/** The list leaves out a plan's method, so the plan itself is read. */
function Tested({ id }: { id: string }) {
  const { data, error, retry } = usePlanData(planPath(id), planSchema);
  return data ? <TenderSimulation plan={data} /> : <Pending what="the plan" error={error} retry={retry} />;
}

/** A test of a price or weather shock. It shows once the backend has the choices for one. */
function NewRun({ options, plans, first }: { options: RunOptions; plans: PlanSummary[]; first: string }) {
  const router = useRouter();
  const [step, setStep] = useState("kind");
  const [moved, setMoved] = useState(false);
  const [plan, setPlan] = useState(first);
  const [kind, setKind] = useState("");
  const [option, setOption] = useState("");
  const [size, setSize] = useState("");
  const go = (id: string) => { setMoved(true); setStep(id); };
  const list = kind === "shock" ? options.shocks : options.alternatives;
  const picked = list.find(({ code }) => code === option);
  const sizes = options.shocks.find(({ code }) => kind === "shock" && code === option)?.sizes ?? [];
  const steps: GuideStep[] = [
    { id: "plan", name: "Plan", done: !!plan, answer: plans.find(({ id }) => id === plan)?.name },
    { id: "kind", name: "Kind of test", done: !!kind, answer: kind && (kind === "shock" ? "Something goes wrong" : "A different choice"), closed: !plan },
    { id: "change", name: "What changes", done: !!picked && (!sizes.length || !!size), answer: [picked?.label, sizes.find(({ code }) => code === size)?.label].filter(Boolean).join(", "), closed: !plan || !kind },
  ];
  async function run() {
    if (!picked) throw new FieldError("run-option", "Choose what changes.");
    if (sizes.length && !size) throw new FieldError("run-size", "Choose a size.");
    const { data } = await send("POST", "scenarios", runSchema, { plan_id: plan, test_type: kind, option_code: option, ...(size && { size_code: size }) });
    router.push(`/sandbox/${at(data.id)}`);
  }
  return (
    <Guide title="Your test" steps={steps} current={step} onStep={go}>
      {step === "plan" ? <StepForm key="plan" moved={moved} title="Which plan do you want to test?" onNext={() => { if (!plan) throw new FieldError("run-plan", "Choose a plan."); go("kind"); }}>
        <Field id="run-plan" label="Plan">{(props) => <select {...props} value={plan} onChange={(event) => setPlan(event.target.value)}><option value="">Choose a plan</option>{plans.map(({ id, name }) => <option key={id} value={id}>{name} ({id})</option>)}</select>}</Field>
      </StepForm> : null}
      {step === "kind" ? <StepForm key="kind" moved={moved} title="What do you want to test?" onBack={() => go("plan")} onNext={() => { if (!kind) throw new FieldError("run-kind", "Choose a kind of test."); go("change"); }}>
        <Choices id="run-kind" legend="Kind of test" hideLegend value={kind ? [kind] : []} onChange={([value]) => { setKind(value); setOption(""); setSize(""); }}
          options={[{ value: "shock", label: "Something goes wrong", detail: "Prices rise, or the weather stops work" }, { value: "option", label: "A different choice", detail: "Another method, or other lots" }]} />
      </StepForm> : null}
      {step === "change" ? <StepForm key="change" moved={moved} title="What changes?" next="Run test" onBack={() => go("kind")} onNext={run}>
          <Choices id="run-option" legend="Change" options={list.map(({ code, label }) => ({ value: code, label }))} value={option ? [option] : []} onChange={([code]) => { setOption(code); setSize(""); }} />
          {sizes.length ? <Choices id="run-size" legend="Size" columns options={sizes.map(({ code, label }) => ({ value: code, label }))} value={size ? [size] : []} onChange={([code]) => setSize(code)} /> : null}
      </StepForm> : null}
    </Guide>
  );
}
