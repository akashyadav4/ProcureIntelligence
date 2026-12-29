import { canShowRange, minimumForRange, monthAxis, monthsLabel, type Timeline } from "./plan-data";
import styles from "./planning.module.css";

/** A plan's months beside the range of similar projects. `tenders` is how many past tenders the range comes from, when it is known. */
export function TimelineResult({ timeline, tenders = 0 }: { timeline: Timeline; tenders?: number }) {
  const { planned_months: months, comparable_project_count: count, message } = timeline;
  if (!canShowRange(timeline, tenders)) return <>
    {months === null ? null : <p>Your plan takes {months} {months === 1 ? "month" : "months"}.</p>}
    <p className={styles.muted}>{tenders ? <>There {tenders === 1 ? "is" : "are"} only {tenders} past {tenders === 1 ? "tender" : "tenders"} to compare with.</> : count ? <>There {count === 1 ? "is" : "are"} only {count} similar {count === 1 ? "project" : "projects"}.</> : "There are no finished projects to compare with yet."} A range needs at least {minimumForRange}, so none is shown.</p>
  </>;

  const { planned_months: planned, predicted } = timeline;
  const { end, ticks } = monthAxis([planned, predicted.high]);
  const at = (months: number) => `${(months / end) * 100}%`;
  return <>
    <p className={styles.finding}>{message}</p>
    <div className={styles.chart}>
      <p><span>Your plan</span><strong>{monthsLabel({ low: planned, high: planned })}</strong></p>
      <div className={styles.lane} aria-hidden="true"><i data-mark="plan" style={{ width: at(planned) }} /></div>
      <p><span>{tenders ? "Past tenders" : "Similar projects"}</span><strong>{monthsLabel(predicted)}</strong></p>
      <div className={styles.lane} aria-hidden="true"><i data-mark="range" style={{ left: at(predicted.low), width: at(Math.max(predicted.high - predicted.low, end / 100)) }} /></div>
      <div className={styles.axis} aria-hidden="true">{ticks.map((tick) => <span key={tick} style={{ left: at(tick) }}>{tick}</span>)}</div>
      <p className={styles.axisName} aria-hidden="true">Months</p>
    </div>
    <p className={styles.source}><strong>Source:</strong> {tenders ? `${tenders} past tenders from ${count} ${count === 1 ? "project" : "projects"}` : `${count} similar projects`}.</p>
  </>;
}
