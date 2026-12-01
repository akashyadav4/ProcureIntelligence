import { ArrowUpRight, ChevronDown } from "lucide-react";
import { useSyncExternalStore } from "react";
import { formatDate, sourceUrl } from "../monitoring/monitoring-data";
import { MonitoringState } from "../monitoring/monitoring-detail";
import { milestoneDateScale, milestonePredictions, milestoneProgress, projectTimelinesSchema, stageTiming, timelineStageName, type ProcurementTimeline, type ProjectTimelines } from "./package-timeline-data";
import type { useMonitoring } from "../monitoring/use-monitoring";

const series = [
  { key: "plannedDate", label: "Planned", kind: "planned" },
  { key: "actualDate", label: "Actual", kind: "actual" },
  { key: "prediction", label: "Derived prediction", kind: "predicted" },
] as const;

function currentDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function subscribeToDate(listener: () => void) {
  const timer = window.setInterval(listener, 60_000);
  window.addEventListener("focus", listener);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", listener);
  };
}

function TimelineContent({ timeline }: { timeline: ProcurementTimeline }) {
  const today = useSyncExternalStore(subscribeToDate, currentDate, () => timeline.asOf);
  const timedStages = timeline.stages.map((stage) => stageTiming(stage, today, timeline.contractEnded));
  const delayedStages = timedStages.filter(({ delayDays }) => delayDays > 0);
  const delayChecks = timedStages.filter(({ actualDays, comparisonDays }) => actualDays !== null && comparisonDays !== null);
  const predictions = milestonePredictions(timeline);
  const milestones = timeline.milestones.map((milestone) => ({ ...milestone, prediction: predictions[milestone.key]?.date ?? null }));
  const visibleSeries = series.filter(({ key }) => milestones.some((milestone) => milestone[key]));
  const scale = milestoneDateScale(milestones.flatMap((milestone) => series.flatMap(({ key }) => milestone[key] ? [milestone[key]] : [])));
  const tickFormat = new Intl.DateTimeFormat("en-US", { month: "short", ...(scale && scale.end - scale.start < 180 * 86_400_000 ? { day: "numeric" as const } : { year: "numeric" as const }), timeZone: "UTC" });
  const planUrl = sourceUrl(timeline.plan?.url);
  const nextMilestone = timeline.milestones.find(({ plannedDate, actualDate }) => plannedDate && !actualDate);
  const activeStages = timedStages.filter(({ key, status }) => status === "in_progress" && key !== "tender_to_signing");
  const dateConflicts = timeline.stages.filter(({ start, end }) => start && end && end < start);

  return <div className="procurement-timeline">
    <header className="timeline-heading">
      <div><h2>Procurement timeline</h2><p>Actual through <time dateTime={today}>{formatDate(today)}</time> · {timeline.contractEnded ? "Contract ended" : timeline.status}</p></div>
      {planUrl && <a className="timeline-plan-link" href={planUrl} target="_blank" rel="noreferrer">Procurement plan <ArrowUpRight size={15} aria-hidden="true" /></a>}
    </header>
    <dl className="timeline-summary">
      <div><dt>Current stage</dt><dd>{timeline.contractEnded ? "Contract ended" : activeStages.length ? activeStages.map((stage) => <span key={stage.key}>{timelineStageName(stage.label)}{stage.actualDays !== null && <small>Actual {stage.actualDays} days</small>}</span>) : "Not reported"}</dd></div>
      <div><dt>Delay</dt><dd>{delayedStages.length ? <details className="timeline-delay-details">
        <summary>{delayedStages.length} {delayedStages.length === 1 ? "stage" : "stages"} <ChevronDown size={13} aria-hidden="true" /></summary>
        <ul>{delayedStages.map((stage) => <li key={stage.key}><strong>{stage.label}</strong><span>Actual {stage.actualDays} days · {stage.delayBasis === "planned" ? "Planned" : "Predicted"} {stage.comparisonDays} days · Delay {stage.delayDays} days</span></li>)}</ul>
      </details> : delayChecks.length ? "—" : "Insufficient duration data"}</dd></div>
      <div><dt>{timeline.contractEnded ? "Planned completion" : "First milestone to confirm"}</dt><dd>{timeline.contractEnded
        ? formatDate(timeline.milestones.find(({ key }) => key === "completion")?.plannedDate)
        : nextMilestone ? <>{nextMilestone.label}<small>{formatDate(nextMilestone.plannedDate)}</small></> : "No open planned milestone"}</dd></div>
    </dl>
    <section className="timeline-chart" aria-labelledby="timeline-chart-title">
      <h3 id="timeline-chart-title">Milestones</h3>
      <ul className="timeline-legend" aria-label="Chart legend">
        {visibleSeries.map(({ label, kind }) => <li key={kind}><span className="timeline-date-marker" data-kind={kind} aria-hidden="true" />{label}</li>)}
      </ul>
      {scale && <div className="timeline-calendar-axis" aria-hidden="true"><div>{scale.ticks.map((tick, index) => <span key={tick} style={{ left: `${index * 25}%` }}>{tickFormat.format(tick)}</span>)}</div></div>}
      {milestones.length ? <ul className="timeline-calendar-rows">
        {milestones.map((milestone) => {
          const progress = milestoneProgress(milestone);
          const prediction = predictions[milestone.key];
          const rowSeries = series.filter(({ key }) => key !== "prediction" || (!milestone.actualDate && !timeline.contractEnded));
          return <li key={milestone.key}><details className="timeline-milestone-row">
            <summary>
              <span className="timeline-milestone-label"><strong>{milestone.label}</strong><span data-tone={progress.tone}>{progress.label}</span></span>
              <span className="timeline-calendar-track" aria-hidden="true">
                {scale && rowSeries.map(({ key, label, kind }) => milestone[key] && <span className="timeline-date-marker" key={key} data-kind={kind}
                  title={`${label}: ${formatDate(milestone[key])}`} style={{ left: `${(Date.parse(milestone[key]) - scale.start) / (scale.end - scale.start) * 100}%` }} />)}
                {!rowSeries.some(({ key }) => milestone[key]) && <span className="timeline-no-date">—</span>}
              </span>
              <span className="sr-only">{rowSeries.map(({ key, label }) => `${label}: ${milestone[key] ? formatDate(milestone[key]) : "not available"}`).join(". ")}</span>
              <ChevronDown className="timeline-row-chevron" size={16} aria-hidden="true" />
            </summary>
            <div className="timeline-milestone-detail">
              <dl>{rowSeries.map(({ key, label }) => <div key={key}><dt>{label}</dt><dd>{milestone[key] ? <time dateTime={milestone[key]}>{formatDate(milestone[key])}</time> : "—"}</dd></div>)}</dl>
              {prediction && <div className="timeline-prediction-calculation"><strong>Prediction calculation</strong>
                <ol>{prediction.steps.map((step) => <li key={step.stage}>{formatDate(step.start)} + {step.days} predicted days = {formatDate(step.end)}<span>{step.stage}</span></li>)}</ol>
                <p>{prediction.steps.length > 1 ? "This estimate starts from the actual tender notice date and includes the predicted signing date." : "This estimate starts from a recorded actual date."}</p>
              </div>}
              {!milestone.actualDate && !prediction && !timeline.contractEnded && <p>No prediction is available for this milestone.</p>}
            </div>
          </details></li>;
        })}
      </ul> : <p>No milestones are available.</p>}
      <p className="timeline-chart-note">Select a milestone to see its dates and calculation. A dash means the date is unavailable.</p>
    </section>
    {(timeline.caveats.length > 0 || dateConflicts.length > 0) && <section className="timeline-notes" aria-label="Timeline checks">
      <h3>Timeline checks</h3><ul>
        {timeline.caveats.map((note) => <li key={note}>{note}</li>)}
        {dateConflicts.map((stage) => <li key={stage.key}>{timelineStageName(stage.label)} has an end date before its start date. Check the source dates before revising the plan.</li>)}
      </ul>
    </section>}
    <p className="timeline-source">Source data as of {formatDate(timeline.asOf)}.</p>
    {timeline.plan && <p className="timeline-source">Plan dated {formatDate(timeline.plan.date)} · {timeline.plan.locatedBy} · Document {timeline.plan.docId}</p>}
  </div>;
}

export function ProjectPackageTimeline({ request, packageId, projectId }: {
  request: ReturnType<typeof useMonitoring<ProjectTimelines>>;
  packageId: string;
  projectId: string;
}) {
  const parsed = projectTimelinesSchema.safeParse(request.data);
  const project = parsed.data?.projectId === projectId ? parsed.data : undefined;
  const timeline = project?.packages.find((record) => record.packageId === packageId && record.projectId === projectId);
  if (!project) return <MonitoringState resource="project timelines" retry={request.retry}
    error={request.error ?? (request.data ? "Could not read the timelines for this project." : undefined)} />;
  if (!timeline) return <><h2>Procurement timeline</h2><p>The procurement plan has no timeline for this package.</p></>;
  return <TimelineContent key={packageId} timeline={timeline} />;
}
