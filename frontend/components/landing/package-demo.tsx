"use client";

import type { CSSProperties } from "react";
import { Info, Link2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { lessons, records } from "./package-demo-data";
import { PlanningBrief } from "./planning-brief";

const stages = [
  { name: "Preparation", endMonth: 2, detail: "Confirm the scope and prepare the bidding documents." },
  { name: "Bidding", endMonth: 4, detail: "Publish the request and give bidders time to respond." },
  { name: "Evaluation", endMonth: 7, detail: "Review the bids against the stated criteria." },
  { name: "Contracting", endMonth: 10, detail: "Complete the award and sign the contract." },
];

const months = [0, 5, 10, 15];
const maxDuration = months[months.length - 1];
const formatMonth = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const samples = {
  all: {
    count: 24,
    start: 7,
    end: 11,
    median: "9 months",
  },
  country: {
    count: 8,
    start: 8,
    end: 13,
    median: "Not shown",
  },
};

export function PackageDemo() {
  const [stage, setStage] = useState(0);
  const [sample, setSample] = useState<keyof typeof samples>("all");
  const [plan, setPlan] = useState(10);
  const [selectedLessons, setSelectedLessons] = useState(["L1"]);
  const [openRecord, setOpenRecord] = useState<string | null>(null);
  const [openLesson, setOpenLesson] = useState<string | null>("L1");
  const [selectedRecords, setSelectedRecords] = useState<string[]>([]);
  const schedule = stages.map((phase, index) => {
    const from = (stages[index - 1]?.endMonth ?? 0) * plan / 10;
    const to = phase.endMonth * plan / 10;
    return { ...phase, from, to, range: `Months ${formatMonth.format(from)}–${formatMonth.format(to)}` };
  });
  const { count, start, end, median } = samples[sample];
  const range = `${start}–${end} months`;
  const position = plan < start ? "below" : plan > end ? "above" : "within";
  const planSummary = `The ${plan}-month plan is ${position} the historical range.`;
  const visibleRecords = records.filter((record) => sample === "all" || record.sameCountry);
  const briefLessons = lessons.filter(({ id }) => selectedLessons.includes(id));
  const weakEvidence = sample === "country";
  const EvidenceIcon = weakEvidence ? TriangleAlert : Info;

  return (
    <div className="features" id="how-it-works">
      <section className="feature-story feature-comparables" id="example" aria-labelledby="comparables-title">
        <div className="wrap feature-spread">
          <header className="feature-copy">
            <h2 id="comparables-title">Find projects worth comparing</h2>
            <p>PRISM finds past procurements with a similar scope and method. The records show which projects offer a useful comparison and where the differences matter.</p>
            <label className="sample-filter">
              <span>Compare with</span>
              <select className="country-filter" value={sample} onChange={(event) => {
                setSample(event.target.value === "country" ? "country" : "all");
                setOpenRecord(null);
              }}>
                <option value="all">All countries</option>
                <option value="country">Same country</option>
              </select>
            </label>
            <p className="feature-meta" role="status"><strong>{count} matches</strong> · {visibleRecords.length} records shown</p>
          </header>
          <div className="demo-records comparison-visual">
            <div className="comparison-heading"><strong>Comparable procurements</strong><span>Time to signing <span className="evidence-code">D1</span></span></div>
            {visibleRecords.map((record) => (
              <details className="demo-disclosure" key={record.id} open={openRecord === record.id}>
                <summary onClick={(event) => {
                  event.preventDefault();
                  setOpenRecord(openRecord === record.id ? null : record.id);
                }}>
                  <span><strong>{record.name}</strong><small>[{record.id}] · {record.sameCountry ? "Same country" : "Other country"}</small></span>
                  <span>{record.duration} months</span>
                  <span className="comparison-track" aria-hidden="true"><span data-evidence-shape="comparison" style={{ width: `${record.duration / 15 * 100}%` }} /></span>
                </summary>
                <div className="demo-disclosure-body">
                  <p><strong>Scope.</strong> {record.scope}</p>
                  <p><strong>Method and value.</strong> Request for bids · {record.budget}</p>
                  <p><strong>Comparison.</strong> {record.context}</p>
                  <label className="demo-check">
                    <input type="checkbox" checked={selectedRecords.includes(record.id)} onChange={(event) => {
                      const checked = event.target.checked;
                      setSelectedRecords((current) => checked ? [...current, record.id] : current.filter((id) => id !== record.id));
                    }} />
                    Include this record in the brief
                  </label>
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="feature-story feature-timeline" id="procurement-timeline" aria-labelledby="timeline-title">
        <div className="wrap">
          <header className="feature-copy">
            <h2 id="timeline-title">How long could procurement take?</h2>
            <p>PRISM compares the proposed schedule with the range seen on similar procurements. A wider range or fewer records shows where the estimate needs a closer look.</p>
          </header>
          <div className="timeline-spread">
            <div>
              <div className="demo-summary">
                <dl className="demo-metrics" aria-live="polite">
                  <div><dt>Comparable packages</dt><dd key={count}>{count}</dd></div>
                  <div><dt>Historical range</dt><dd key={range}>{range}</dd></div>
                  <div><dt>Median</dt><dd key={median}>{median}</dd></div>
                </dl>
                <a className="citation" href="#example">
                  <Link2 aria-hidden="true" /> [D1] Package records
                </a>
              </div>
              <div className="benchmark" data-sample={sample} style={{ "--plan-position": `${plan / maxDuration * 100}%` } as CSSProperties}>
                <div className="benchmark-heading">
                  <h3>Test the proposed timeline</h3>
                  <span>Months from start to signing</span>
                </div>
                <label className="demo-range">
                  <span>Proposed duration <strong>{plan} months</strong></span>
                  <input type="range" min={6} max={maxDuration} value={plan} aria-label="Proposed duration" aria-valuetext={`${plan} months`} onChange={(event) => setPlan(event.target.valueAsNumber)} />
                </label>
                <div className="benchmark-scale" aria-hidden="true">
                  <div className="benchmark-track">
                    <span className="benchmark-range" data-evidence-shape="timeline" />
                    <span className="benchmark-median" />
                    <span className="benchmark-plan" />
                  </div>
                  <div className="benchmark-ticks">
                    {months.map((month) => <span key={month}>{month}</span>)}
                  </div>
                </div>
                <ul className="benchmark-legend">
                  <li><span data-marker="range" /> Historical range</li>
                  {!weakEvidence && <li><span data-marker="median" /> Median</li>}
                  <li><span data-marker="plan" /> Proposed duration</li>
                </ul>
                <p className="benchmark-note" data-weak={weakEvidence} role="status">
                  <EvidenceIcon aria-hidden="true" />
                  <span>{planSummary}{weakEvidence && <> <strong>Weak evidence.</strong> Only {count} similar packages match.</>}</span>
                </p>
              </div>
            </div>
            <div className="timeline-phases">
              <div className="phase-heading">
                <h3>{plan}-month phase schedule</h3>
                <p>Phase lengths scale with the proposed duration. Select a phase to see what it covers.</p>
              </div>
              <div className="chart" role="group" aria-label="Procurement schedule by phase">
                {schedule.map(({ name, range, from, to }, index) => (
                  <button
                    key={name}
                    className="chart-row"
                    type="button"
                    aria-label={`${name}, ${range}`}
                    aria-pressed={stage === index}
                    onClick={() => setStage(index)}
                  >
                    <span>{name}</span>
                    <span className="chart-track" aria-hidden="true">
                      <span className={`chart-bar chart-bar-${index}`} style={{
                        "--phase-start": `${from / maxDuration * 100}%`,
                        "--phase-width": `${(to - from) / maxDuration * 100}%`,
                      } as CSSProperties} />
                    </span>
                  </button>
                ))}
                <div className="chart-scale" aria-hidden="true">
                  <span>Months</span>
                  <div className="chart-axis">{months.map((month) => <span key={month}>{month}</span>)}</div>
                </div>
              </div>
              <div className="chart-detail" aria-live="polite">
                <div key={stage} className="chart-detail-inner">
                  <strong>{schedule[stage].name} · {schedule[stage].range}</strong>
                  <p>{schedule[stage].detail}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="feature-story feature-lessons" id="project-lessons" aria-labelledby="lessons-title">
        <div className="wrap feature-spread">
          <header className="feature-copy">
            <h2 id="lessons-title">Put past lessons to work</h2>
            <p>PRISM finds relevant lessons in project reports and links to the exact passage. Check what happened and decide which lessons belong in the next plan.</p>
            <p className="feature-meta" role="status"><strong>{briefLessons.length}</strong> {briefLessons.length === 1 ? "lesson selected" : "lessons selected"}</p>
          </header>
          <div className="demo-records lesson-visual">
            <div className="comparison-heading"><strong>Project completion report</strong><span>Source passages <span className="evidence-code" data-source="report">L1</span></span></div>
            {lessons.map(({ id, title, phase, page, excerpt }) => (
              <details className="demo-disclosure" key={id} open={openLesson === id}>
                <summary onClick={(event) => {
                  event.preventDefault();
                  setOpenLesson(openLesson === id ? null : id);
                }}>
                  <span><strong>{title}</strong><small>[{id}] · {phase}</small></span>
                  {selectedLessons.includes(id) && <span>In brief</span>}
                </summary>
                <div className="demo-disclosure-body">
                  <p className="demo-source">Project completion report · p. {page}</p>
                  <blockquote data-selected={selectedLessons.includes(id)}><span data-evidence-shape="lesson">{excerpt}</span></blockquote>
                  <label className="demo-check">
                    <input type="checkbox" checked={selectedLessons.includes(id)} onChange={(event) => {
                      const checked = event.target.checked;
                      setSelectedLessons((current) => checked ? [...current, id] : current.filter((item) => item !== id));
                    }} />
                    Include this lesson in the brief
                  </label>
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="feature-story feature-brief" id="planning-brief" aria-labelledby="planning-brief-title">
        <div className="wrap">
          <header className="feature-copy">
            <h2 id="planning-brief-title">A brief you can check</h2>
            <p>PRISM brings the schedule, records, and lessons into a planning brief. Each citation opens the evidence a specialist can check before making a decision.</p>
          </header>
          <PlanningBrief
            plan={plan}
            start={start}
            end={end}
            count={count}
            planSummary={planSummary}
            weakEvidence={weakEvidence}
            selectedRecords={selectedRecords}
            selectedLessons={selectedLessons}
          />
        </div>
      </section>
    </div>
  );
}
