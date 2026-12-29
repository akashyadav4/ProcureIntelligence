"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import styles from "../shared/spaces.module.css";
import { DataTable } from "../shared/ui";
import { nameOf, show, ticksTo, type Point } from "./dashboard-data";
import own from "./workbench.module.css";

const series = [{ key: "predicted", label: "Predicted" }, { key: "actual", label: "Actual" }] as const;
const months = (value: number | null) => (value === null ? "No data" : show(value, "months"));

/** Predicted and actual time to sign, as two lines over time. */
export function DurationChart({ points }: { points: Point[] }) {
  const [asTable, setAsTable] = useState(false);
  const [at, setAt] = useState<number>();
  const id = useId();
  const ticks = ticksTo(Math.max(...points.flatMap(({ actual, predicted }) => [actual ?? 0, predicted ?? 0])));
  const top = ticks[ticks.length - 1];
  const last = points.length - 1;
  const x = (index: number) => (last ? (index / last) * 100 : 50);
  const y = (value: number) => 100 - (value / top) * 100;
  const every = Math.ceil(points.length / 12);
  const here = at === undefined ? undefined : points[at];

  /** The unbroken stretches of a line: a month without data leaves a gap. */
  const runs = (key: (typeof series)[number]["key"]) => points.reduce<[number, number][][]>((all, point, index) => {
    const value = point[key];
    if (value === null) return [...all, []];
    all[all.length - 1].push([x(index), y(value)]);
    return all;
  }, [[]]).filter((run) => run.length);

  function follow(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.min(last, Math.max(0, Math.round(((event.clientX - box.left) / box.width) * last))));
  }
  function move(event: KeyboardEvent) {
    const next = { ArrowLeft: Math.max(0, (at ?? points.length) - 1), ArrowRight: Math.min(last, (at ?? -1) + 1), Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setAt(next);
  }

  return (
    <div>
      <div className={styles.rowApart}>
        <ul className={own.legend}>{series.map(({ key, label }) => <li key={key}><i data-series={key} aria-hidden="true" />{label}</li>)}</ul>
        <button type="button" className={own.asTable} onClick={() => setAsTable(!asTable)}>{asTable ? "View as chart" : "View as table"}</button>
      </div>
      {asTable ? <DataTable caption="Predicted and actual time to sign" rows={points} rowKey={({ key }) => key} columns={[
        { label: "Period", cell: ({ key }) => nameOf(key).long }, { label: "Predicted", number: true, cell: ({ predicted }) => months(predicted) }, { label: "Actual", number: true, cell: ({ actual }) => months(actual) },
      ]} /> : <div className={own.chart}>
        <div className={own.scale} aria-hidden="true">{ticks.map((tick) => <span key={tick} style={{ top: `${y(tick)}%` }}>{tick}</span>)}</div>
        <div className={own.plot} tabIndex={0} role="group" aria-label="Predicted and actual time to sign, in months. Use the left and right arrow keys to read each period."
          onPointerMove={follow} onPointerDown={follow} onPointerLeave={() => setAt(undefined)} onKeyDown={move} onBlur={() => setAt(undefined)}>
          <div className={own.drawing}>
            {ticks.map((tick) => <hr key={tick} aria-hidden="true" style={{ top: `${y(tick)}%` }} />)}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <defs>{series.map(({ key }) => <linearGradient key={key} id={`${id}${key}`} data-series={key} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--line)" stopOpacity=".2" /><stop offset="1" stopColor="var(--line)" stopOpacity="0" /></linearGradient>)}</defs>
              {series.map(({ key }) => runs(key).map((run) => {
                const line = `M${run.map(([px, py]) => `${px} ${py}`).join("L")}`;
                return <g key={`${key}${run[0][0]}`} data-series={key}><path fill={`url(#${id}${key})`} d={`${line}L${run[run.length - 1][0]} 100L${run[0][0]} 100Z`} /><path data-part="line" d={line} /></g>;
              }))}
            </svg>
            {here && at !== undefined ? <span className={own.cross} style={{ left: `${x(at)}%` }} aria-hidden="true" /> : null}
            {series.map(({ key }) => {
              const index = at ?? last;
              const value = points[index]?.[key];
              return value == null ? null : <i key={key} className={own.dot} data-series={key} aria-hidden="true" style={{ left: `${x(index)}%`, top: `${y(value)}%` }} />;
            })}
            {here && at !== undefined ? <div className={own.tip} data-side={at > last / 2 ? "left" : "right"} style={{ left: `${x(at)}%` }} aria-hidden="true">
              <p>{nameOf(here.key).long}</p>
              {series.map(({ key, label }) => <p key={key}><i data-series={key} /><strong>{months(here[key])}</strong> {label}</p>)}
            </div> : null}
          </div>
          <p className="sr-only" aria-live="polite">{here ? `${nameOf(here.key).long}. ${series.map(({ key, label }) => `${label}: ${months(here[key])}`).join(". ")}.` : ""}</p>
        </div>
        <ol className={own.times} aria-hidden="true">{points.map(({ key }, index) => (index % every ? null : <li key={key} style={{ left: `${x(index)}%` }}>{nameOf(key).short}</li>))}</ol>
      </div>}
    </div>
  );
}
