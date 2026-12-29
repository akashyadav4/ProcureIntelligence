"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { countryName, formatDate } from "@/app/workspace/monitoring/monitoring-data";
import { methodLabel, minimumForRange, monthAxis, monthsLabel, type PlanSummary } from "@/app/workspace/planning/plan-data";
import { addDays, DAYS_IN_MONTH, daysBetween, monthsOf, signedWithin, tenderRecordsSchema, timesByMethod, type MethodTimes } from "@/app/workspace/planning/tender-times";
import { at, useContract } from "../shared/contract";
import { Field } from "../shared/guide";
import styles from "../shared/spaces.module.css";
import { DataTable, Pending } from "../shared/ui";
import own from "./sandbox.module.css";

type TestedPlan = Pick<PlanSummary, "country" | "target_date"> & { method?: string | null };
const PLAY_MS = 4_000;
const HEIGHT = 64;
const months = (days: number) => { const count = monthsOf(days); return `${count} ${count === 1 ? "month" : "months"}`; };
const middleLabel = ({ low, high }: { low: number; high: number }) => monthsLabel({ low: monthsOf(low), high: monthsOf(high) });
const stillness = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Plays the past tenders of a plan's country against its dates. All of it comes from records, and nothing is saved. */
export function TenderSimulation({ plan }: { plan: TestedPlan }) {
  const { data, error, retry } = useContract(`geospatial?country=${at(plan.country)}`, tenderRecordsSchema);
  if (!data) return <Pending what="past tenders" error={error} retry={retry} />;
  const times = timesByMethod(data.packages);
  if (!times.length) return <p className={styles.muted}>PRISM has no finished tenders for {countryName(plan.country) || plan.country}, so there is nothing to compare with.</p>;
  return <Simulation plan={plan} times={times} />;
}

function Simulation({ plan, times }: { plan: TestedPlan; times: MethodTimes[] }) {
  const [start, setStart] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [method, setMethod] = useState(times.some((item) => item.method === plan.method) ? plan.method! : times[0].method);
  const { end, ticks } = monthAxis(times.map(({ tenders }) => tenders.at(-1)!.days / DAYS_IN_MONTH));
  const last = Math.round(end * DAYS_IN_MONTH);
  const allowed = plan.target_date && start ? daysBetween(start, plan.target_date) : undefined;
  // Time runs to the target date, or through every tender when there is none.
  const finish = allowed !== undefined && allowed > 0 ? Math.min(allowed, last) : last;
  const [day, setDay] = useState(() => (stillness() ? finish : 0));
  const [playing, setPlaying] = useState(() => !stillness());

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let began: number | undefined;
    const tick = (now: number) => {
      began ??= now;
      const share = Math.min(1, (now - began) / PLAY_MS);
      setDay(Math.round(share * finish));
      if (share < 1) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, finish]);

  const chosen = times.find((item) => item.method === method)!;
  const { tenders, middle } = chosen;
  const signed = signedWithin(tenders, day);
  const left = (days: number) => `${(Math.min(Math.max(days, 0), last) / last) * 100}%`;
  const projects = Math.max(...times.map((item) => item.projects));
  function play() {
    if (playing) return setPlaying(false);
    if (stillness()) return setDay(finish);
    setPlaying(true);
  }

  return (
    <div className={own.simulation}>
      <div className={own.controls}>
        <Field id="sim-method" label="Procurement method">{(props) => <select {...props} value={method} onChange={(event) => setMethod(event.target.value)}>
          {times.map((item) => <option key={item.method} value={item.method}>{methodLabel(item.method)}{item.method === plan.method ? " (your plan)" : ""}</option>)}
        </select>}</Field>
        <Field id="sim-start" label="First notice">{(props) => <input {...props} type="date" value={start} onChange={(event) => setStart(event.target.value)} />}</Field>
      </div>

      <div className={own.finding}>
        {allowed === undefined ? <p>{start ? "Set a target date on the plan to compare it with these tenders." : "Enter a first notice date."}</p>
          : allowed <= 0 ? <p>The first notice is not before the plan&apos;s target date, {formatDate(plan.target_date!)}. Choose an earlier notice.</p>
          : <p><strong>{signedWithin(tenders, allowed)} of {tenders.length}</strong> past tenders were signed within {months(allowed)}, the time your plan leaves until {formatDate(plan.target_date!)}.</p>}
        <p className={styles.muted}>{middle ? <>The middle half took {middleLabel(middle)}.{plan.target_date ? <> At that pace, three in four are signed by your target if the first notice is out by {formatDate(addDays(plan.target_date, -middle.high))}.</> : null}</>
          : <>Only {tenders.length} past {tenders.length === 1 ? "tender" : "tenders"} used this method. A typical range needs at least {minimumForRange}, so none is shown.</>}</p>
      </div>

      <div className={own.player}>
        <Button type="button" variant="outline" onClick={play}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}{playing ? "Pause" : "Play"}</Button>
        <label htmlFor="sim-day" className="sr-only">Time since the first notice</label>
        <input id="sim-day" type="range" min={0} max={last} step={1} value={day} aria-valuetext={`${months(day)}: ${signed} of ${tenders.length} signed`}
          onChange={(event) => { setPlaying(false); setDay(Number(event.target.value)); }} />
        <p><strong>{signed} of {tenders.length} signed</strong><span>{months(day)} after the notice{start ? `, ${formatDate(addDays(start, day))}` : ""}</span></p>
      </div>

      <div className="min-w-0" aria-hidden="true">
        <div className={own.lanes}>
        {times.map((item) => <div key={item.method} className={own.lane} data-chosen={item.method === method}>
          <p>{methodLabel(item.method)}<span>{item.tenders.length} {item.tenders.length === 1 ? "tender" : "tenders"}</span></p>
          <svg width="100%" height={HEIGHT}>
            {item.middle ? <rect x={left(item.middle.low)} width={`${((item.middle.high - item.middle.low) / last) * 100}%`} height={HEIGHT} rx="4" /> : null}
            {/* The height only keeps the dots apart. */}
            {item.tenders.map(({ id, name, days }, index) => <circle key={id} cx={left(days)} cy={8 + ((index * 0.618) % 1) * (HEIGHT - 16)} r="4" data-signed={days <= day}><title>{`${name}: ${days} days`}</title></circle>)}
          </svg>
        </div>)}
        <div className={own.marks}>
          <i style={{ left: left(day) }} />
          {allowed !== undefined && allowed > 0 ? <i data-mark="target" style={{ left: left(allowed) }} /> : null}
        </div>
        </div>
        <div className={own.axis}>{ticks.map((tick) => <span key={tick} style={{ left: `${(tick / end) * 100}%` }}>{tick}</span>)}</div>
        <p className={own.key}><span data-key="signed">Signed</span><span data-key="waiting">Not signed yet</span><span data-key="middle">Middle half</span>{allowed !== undefined && allowed > 0 ? <span data-key="target">Your target{allowed > last ? ` (beyond ${end} months)` : ""}</span> : null}<span>Months after the first notice</span></p>
      </div>

      <DataTable caption="Past tenders by method" rows={times} rowKey={(item) => item.method} columns={[
        { label: "Method", cell: (item) => methodLabel(item.method) },
        { label: "Used for", cell: ({ categories }) => categories.join(", ") || <span className={styles.muted}>Not reported</span> },
        { label: "Past tenders", number: true, cell: (item) => item.tenders.length },
        { label: "Middle half", cell: (item) => (item.middle ? middleLabel(item.middle) : <span className={styles.muted}>Too few</span>) },
        ...(allowed !== undefined && allowed > 0 ? [{ label: "Signed in your time", number: true, cell: (item: MethodTimes) => `${signedWithin(item.tenders, allowed)} of ${item.tenders.length}` }] : []),
      ]} />
      <p className={styles.muted}>Finished tenders in {countryName(plan.country) || plan.country}{projects === 1 ? ", from 1 project" : ""}, from first notice to signed contract. This is a record of past tenders, not a forecast.</p>
    </div>
  );
}
