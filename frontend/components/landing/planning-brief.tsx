"use client";

import { FileText, RotateCcw, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { lessons, records } from "./package-demo-data";
import "./planning-brief.css";

type BriefProps = {
  plan: number;
  start: number;
  end: number;
  count: number;
  planSummary: string;
  weakEvidence: boolean;
  selectedRecords: string[];
  selectedLessons: string[];
};

export function PlanningBrief({
  plan, start, end, count, planSummary, weakEvidence,
  selectedRecords, selectedLessons,
}: BriefProps) {
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [replay, setReplay] = useState(0);
  const [entered, setEntered] = useState(false);
  const briefLayout = useRef<HTMLDivElement>(null);
  const sourceHeading = useRef<HTMLHeadingElement>(null);
  const citation = useRef<HTMLButtonElement>(null);
  const sourceRecord = records.find(({ id }) => id === sourceId);
  const sourceLesson = lessons.find(({ id }) => id === sourceId);
  const briefRecords = records.filter(({ id }) => selectedRecords.includes(id));
  const briefLessons = lessons.filter(({ id }) => selectedLessons.includes(id));

  useEffect(() => {
    const layout = briefLayout.current;
    if (!layout) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setEntered(true);
      observer.disconnect();
    }, { rootMargin: "0px 0px -12% 0px" });
    observer.observe(layout);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (sourceId) sourceHeading.current?.focus();
  }, [sourceId]);

  function showSource(event: MouseEvent<HTMLButtonElement>, id: string) {
    citation.current = event.currentTarget;
    setSourceId(id);
  }

  function closeSource() {
    setSourceId(null);
    citation.current?.focus();
  }

  return (
    <>
      <div className="brief-toolbar">
        <button type="button" className="citation brief-replay" onClick={() => {
          setSourceId(null);
          setReplay((current) => current + 1);
        }}><RotateCcw aria-hidden="true" /> Replay assembly</button>
      </div>
      <div className="brief-layout" role="region" aria-label="Planning brief and sources" tabIndex={0} ref={briefLayout} data-entered={entered} data-source-open={sourceId !== null}>
        <article className="demo-brief" aria-label="Draft preview" key={replay}>
          <header className="brief-assembly">
            <FileText aria-hidden="true" />
            <div><h3>Riverbend crossing brief</h3><span>Draft for specialist review</span></div>
          </header>
          <div className="brief-assembly brief-timeline">
            <h4>Procurement timeline</h4>
            <div className="brief-range" aria-hidden="true" style={{
              "--brief-start": `${start / 15 * 100}%`,
              "--brief-width": `${(end - start) / 15 * 100}%`,
              "--brief-plan": `${plan / 15 * 100}%`,
            } as CSSProperties}>
              <span className="brief-range-fill" data-evidence-shape="brief" />
              <span className="brief-plan-marker" />
            </div>
            <div className="brief-axis" aria-hidden="true"><span>0</span><span>5</span><span>10</span><span>15 months</span></div>
            <p>{planSummary} The range is {start}–{end} months across {count} comparable packages.</p>
            {weakEvidence && <p><strong>Weak evidence.</strong> Check the supporting records before using this range.</p>}
            <button className="citation brief-citation evidence-code" type="button" aria-expanded={sourceId === "D1"} onClick={(event) => showSource(event, "D1")}>[D1] Timeline evidence</button>
          </div>
          {briefRecords.length > 0 && (
            <div className="brief-assembly brief-records">
              <h4>Supporting records</h4>
              <ul>{briefRecords.map(({ id, name }) => (
                <li key={id}>{name} <button className="citation brief-citation" type="button" aria-label={`Source for ${name}`} aria-expanded={sourceId === id} onClick={(event) => showSource(event, id)}>[{id}]</button></li>
              ))}</ul>
            </div>
          )}
          <div className="brief-assembly brief-lessons">
            <h4>Lessons to apply</h4>
            {briefLessons.length > 0 ? (
              <ul>{briefLessons.map(({ id, title, action }) => (
                <li key={id}><span data-evidence-shape="brief" data-evidence-tone="report">{action}</span> <button className="citation brief-citation evidence-code" data-source="report" type="button" aria-label={`Source for ${title}`} aria-expanded={sourceId === id} onClick={(event) => showSource(event, id)}>[{id}]</button></li>
              ))}</ul>
            ) : <p>Select a lesson to include it in this draft.</p>}
          </div>
        </article>

        {sourceId && (
          <aside className="brief-source" aria-labelledby="brief-source-title" key={sourceId} onKeyDown={(event) => {
            if (event.key === "Escape") closeSource();
          }}>
            <header>
              <h3 id="brief-source-title" ref={sourceHeading} tabIndex={-1}>
                [{sourceId}] {sourceLesson?.title ?? sourceRecord?.name ?? "Timeline evidence"}
              </h3>
              <button type="button" className="brief-source-close" aria-label="Close source" onClick={closeSource}><X aria-hidden="true" /></button>
            </header>
            {sourceLesson && (
              <>
                <p>Project completion report · p. {sourceLesson.page}</p>
                <blockquote>{sourceLesson.excerpt}</blockquote>
              </>
            )}
            {sourceRecord && (
              <>
                <p>{sourceRecord.duration} months · {sourceRecord.budget}</p>
                <blockquote>{sourceRecord.scope}</blockquote>
                <p>{sourceRecord.context}</p>
              </>
            )}
            {sourceId === "D1" && (
              <>
                <p>{count} comparable packages · {start}–{end} months from start to signing</p>
                <ul>{records.filter(({ sameCountry }) => !weakEvidence || sameCountry).map(({ id, name, duration }) => (
                  <li key={id}><span>{name}</span><strong>{duration} months</strong></li>
                ))}</ul>
              </>
            )}
          </aside>
        )}
      </div>
    </>
  );
}
