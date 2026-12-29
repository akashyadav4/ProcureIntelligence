"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { monthsLabel, riskLabels } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { messageOf } from "@/lib/api-client";
import { at, runSchema, send, useContract } from "../shared/contract";
import styles from "../shared/spaces.module.css";
import { Card, DataTable, PageHead, Pending } from "../shared/ui";
import { Why } from "../shared/why";
import { planUrl } from "../plans/phases";

const price = (percent: number) => (percent ? `${Math.abs(percent)}% ${percent > 0 ? "above" : "below"} similar contracts` : "In line with similar contracts");

export function RunResult({ id }: { id: string }) {
  const [version, setVersion] = useState(0);
  const { data: run, error, retry, replace } = useContract(`scenarios/${at(id)}`, runSchema, version);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const working = run?.status === "running" || run?.status === "queued";
  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => setVersion((value) => value + 1), 1_000);
    return () => clearTimeout(timer);
  }, [working, version, run]);

  const head = <PageHead title={run?.name ?? "Test result"} back={{ href: "/sandbox", label: "Sandbox" }}>{run ? <Button asChild variant="outline"><Link href={planUrl(run.plan_id)}>Open plan {run.plan_id}</Link></Button> : null}</PageHead>;
  if (!run) return <>{head}<Pending what="the result" error={error} retry={retry} /></>;
  if (working) return <>{head}<p role="status">The test is running…</p></>;
  const { before, after } = run;
  if (run.status === "failed" || !before || !after) return <>{head}<p role="alert" className={styles.error}>This test could not be finished. Run it again from the sandbox.</p></>;

  async function saveToPlan() {
    if (state.busy) return;
    setState({ busy: true });
    try {
      replace((await send("POST", `scenarios/${at(id)}/save-to-plan`, runSchema)).data);
      setState({});
    } catch (cause) {
      setState({ error: messageOf(cause) });
    }
  }
  return <>
    {head}
    <div className={styles.stack}>
      <Card title="Before and after" action={run.claim_id ? <Why claimId={run.claim_id} subject="result" /> : null}>
        <DataTable caption="Before and after the change" rowKey={({ name }) => name} rows={[
          { name: "Time to signature", before: monthsLabel(before.duration), after: monthsLabel(after.duration) },
          { name: "Delay risk", before: <StatusBadge tone={before.delay_risk}>{riskLabels[before.delay_risk]}</StatusBadge>, after: <StatusBadge tone={after.delay_risk}>{riskLabels[after.delay_risk]}</StatusBadge> },
          { name: "Price", before: price(before.price_vs_benchmark_percent), after: price(after.price_vs_benchmark_percent) },
        ]} columns={[{ label: "Measure", cell: ({ name }) => name }, { label: "Before", cell: (row) => row.before }, { label: "After", cell: (row) => <strong className="font-semibold">{row.after}</strong> }]} />
        <div className={`${styles.row} mt-5`}>
          {run.saved_to_plan ? <p role="status" className={styles.saved}>Saved to plan {run.plan_id}. Its dates and method stay the same.</p> : <Button type="button" aria-disabled={state.busy} onClick={saveToPlan}>{state.busy ? "Saving…" : "Save result to plan"}</Button>}
          {state.error ? <p role="alert" className={styles.error}>{state.error}</p> : null}
        </div>
      </Card>
      {run.nearby_effects?.length ? <Card title="Effect on nearby procurements"><ul className={styles.lines}>{run.nearby_effects.map(({ name, effect, plan_id }) => <li key={name}>{plan_id ? <Link className={styles.link} href={planUrl(plan_id)}>{name}</Link> : <strong>{name}</strong>}<p className={styles.muted}>{effect}</p></li>)}</ul></Card> : null}
    </div>
  </>;
}
