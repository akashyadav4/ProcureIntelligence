"use client";

import { Button } from "@/components/ui/button";
import { journeyUrl, useJourney } from "./journey-client";
import { benchmarkWarning, lessonSource, type LessonCitation, type OutcomeCase, type StepProps } from "./journey-data";
import { JourneyPanel } from "./journey-panel";
import { StepDone } from "./step-controls";

type Pack = {
  cases?: OutcomeCase[];
  lessonsPending?: boolean;
  gaps: string[];
  comparables: { packageId: string; projectName?: string; method?: string; tenderToAwardDays: number | null; valueUsd: number | null; bidsReceived?: number | null; reason?: string }[];
  lessons: { text: string; cited: boolean; citation?: LessonCitation | null; why?: string[] }[];
};

function Lesson({ lesson }: { lesson: Pack["lessons"][number] }) {
  const source = lesson.citation ? lessonSource(lesson.citation) : undefined;
  return <li>
    <blockquote>{lesson.text}</blockquote>
    {source ? <p className="journey-source">Source: {source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.text}</a> : source.text}{source.project && ` · ${source.project}`}</p>
      : <p className="journey-source">No citation: treat as unsupported.</p>}
    {!!lesson.why?.length && <p className="journey-source">Matched on: {lesson.why.join(", ")}</p>}
  </li>;
}

export function StepEvidence({ packageId, notChecked, onChanged }: StepProps) {
  // the lessons wait on a language model, so everything else is asked for first and shown while they are picked
  const quick = useJourney<Pack>("packages/evidence-pack", packageId, { lessons: "false" });
  const full = useJourney<Pack>("packages/evidence-pack", packageId);
  const data = full.data ?? quick.data;
  return <JourneyPanel title="Support the PPSD" purpose="Evidence for choosing a procurement approach: how comparable procurements ran, what past projects learned, and where the evidence has gaps."
    notChecked={notChecked} findings={[]} onDecide={async () => undefined}
    footer={<StepDone packageId={packageId} step={1} onChanged={onChanged} />}>
    {!data && (quick.loading || full.loading) && <p role="status">Building the evidence pack.</p>}
    {full.error && <p role="alert" className="journey-error">{data ? "The lessons could not be loaded. " : ""}{full.error}</p>}
    {full.empty && <p>No such package in the data.</p>}
    {data && <>
      <div className="journey-note">
        <strong>Gaps in the evidence</strong>
        <ul>{data.gaps.map((gap) => <li key={gap}>{gap}</li>)}</ul>
        {benchmarkWarning(data.comparables.length) && <p>{benchmarkWarning(data.comparables.length)}</p>}
      </div>
      <h3>Comparable packages</h3>
      {data.comparables.length ? <table className="journey-table"><thead><tr><th>Package</th><th>Project</th><th>Method</th><th>Tender to award (days)</th><th>Bids</th><th>Value (US$)</th></tr></thead>
        <tbody>{data.comparables.map((c) => <tr key={c.packageId}><td>{c.packageId}</td><td>{c.projectName}</td><td>{c.method}</td><td>{c.tenderToAwardDays ?? "not timed"}</td><td>{c.bidsReceived ?? "not listed"}</td><td>{c.valueUsd?.toLocaleString("en-US") ?? "unknown"}</td></tr>)}</tbody></table>
        : <p>No comparable packages were found.</p>}
      <h3>Lessons from past reports</h3>
      {data.lessonsPending ? <p role="status">{full.loading ? "Picking the lessons. This can take a while; the rest of the step is ready." : "Lessons did not load."}</p>
        : data.lessons.length ? <ul className="journey-lessons">{data.lessons.map((l) => <Lesson key={l.text} lesson={l} />)}</ul>
        : <p>No lessons are available.</p>}
      <h3>How similar packages turned out</h3>
      {data.cases?.length ? <ul className="journey-lessons">{data.cases.map((c) => <li key={c.packageId}>
        <strong>{c.description || c.packageId}</strong>
        <p className="journey-source">{c.packageId}{c.country && ` · ${c.country}`} · {c.reasons.join(", ")}</p>
        {c.timing && <p>{c.timing.text}</p>}
        {c.interventions.map((x, i) => <p key={i}>{x.date}: {x.what} <strong>What came of it:</strong> {x.result}</p>)}
      </li>)}</ul> : <p>No outcome of a similar package has been recorded in step 8 yet.</p>}
      <p><Button type="button" variant="outline" onClick={() => { window.location.href = journeyUrl("packages/evidence-pack/export", packageId); }}>Download as Word</Button></p>
    </>}
  </JourneyPanel>;
}
