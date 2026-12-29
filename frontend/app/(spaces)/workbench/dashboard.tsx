"use client";

import { ArrowDownRight, ArrowUpRight, Building2, CalendarDays, Minus, Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { messageOf } from "@/lib/api-client";
import styles from "../shared/spaces.module.css";
import { Pending } from "../shared/ui";
import { changeOf, figures, loadDashboard, periods, show, steps, type DashboardData, type Figure, type Pair, type Period, type Step } from "./dashboard-data";
import { DurationChart } from "./duration-chart";
import own from "./workbench.module.css";

/** The figures of the contracts and plans the person can see, for one period. */
export function Dashboard() {
  const [period, setPeriod] = useState<Period>("last_12_months");
  const [step, setStep] = useState<Step>("month");
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ for: string; period: Period; data?: DashboardData; error?: string }>();
  const wanted = `${period} ${step} ${attempt}`;
  useEffect(() => {
    let current = true;
    loadDashboard(period, step).then(
      (data) => { if (current) setLoaded({ for: wanted, period, data }); },
      (error) => { if (current) setLoaded({ for: wanted, period, error: messageOf(error) }); },
    );
    return () => { current = false; };
  }, [period, step, wanted]);
  // The old figures stay on screen, paler, while the new ones load.
  const data = loaded?.data;
  const waiting = loaded?.for !== wanted;
  const length = periods[loaded?.period ?? period].months;

  return <>
    <header className={own.head}>
      <div><h1>Dashboard</h1><p className={styles.muted}>Compared with the {length} months before.</p></div>
      <div className={styles.actions}>
        <div className={own.filters}>
          <span><CalendarDays size={16} aria-hidden="true" /><select aria-label="Period" value={period} onChange={(event) => setPeriod(event.target.value as Period)}>{Object.entries(periods).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}</select></span>
          <span><select aria-label="Chart steps" value={step} onChange={(event) => setStep(event.target.value as Step)}>{Object.entries(steps).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></span>
        </div>
        <Button type="button" onClick={() => print()}><Printer aria-hidden="true" />Print or save as PDF</Button>
      </div>
    </header>
    {!data ? <Pending what="the dashboard" error={waiting ? undefined : loaded?.error} retry={() => setAttempt((value) => value + 1)} /> : <div className={own.dashboard} aria-busy={waiting}>
      <dl className={own.figures}>{figures.map((figure) => <FigureTile key={figure.id} figure={figure} pair={data.figures[figure.id]} />)}</dl>
      <div className={own.lower}>
        <section aria-labelledby="top-suppliers">
          <h2 id="top-suppliers">Top suppliers by contract value</h2>
          {data.suppliers?.length ? <Suppliers items={data.suppliers} total={data.figures.value?.now} /> : <p className={styles.muted}>{data.suppliers ? "No contracts in this period." : "Not available right now."}</p>}
        </section>
        <section aria-labelledby="time-to-sign">
          <h2 id="time-to-sign">Time to sign, in months</h2>
          {data.durations?.length ? <DurationChart key={loaded?.for} points={data.durations} /> : <p className={styles.muted}>{data.durations ? "No contracts in this period." : "Not available right now."}</p>}
        </section>
      </div>
    </div>}
  </>;
}

const arrows = { up: ArrowUpRight, down: ArrowDownRight, same: Minus };

function FigureTile({ figure, pair }: { figure: Figure; pair: Pair | null }) {
  const change = pair && changeOf(figure, pair);
  const Arrow = change ? arrows[change.way] : null;
  return (
    <div>
      <dt>{figure.label}</dt>
      <dd className={own.value}>{pair ? show(pair.now, figure.unit) : <span className={styles.muted}>Not available</span>}
        {change && Arrow ? <span className={own.badge} data-tone={change.tone}>{change.badge}<Arrow size={14} aria-hidden="true" /></span> : null}</dd>
      {change ? <dd className={styles.muted}>{change.text}</dd> : null}
    </div>
  );
}

function Suppliers({ items, total }: { items: NonNullable<DashboardData["suppliers"]>; total?: number }) {
  return (
    <ol className={own.suppliers}>{items.map(({ name, value, contracts }) => <li key={name}>
      <span className={own.mark}><Building2 size={18} aria-hidden="true" /></span>
      <div><strong>{name}</strong>{contracts === null ? null : <p className={styles.muted}>{contracts} {contracts === 1 ? "contract" : "contracts"}</p>}</div>
      <p className={own.amount}>{show(value, "usd")}{total ? <span className={own.badge}>{Math.round((value / total) * 100)}% of value</span> : null}</p>
    </li>)}</ol>
  );
}
