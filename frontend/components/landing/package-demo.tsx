"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { Info, Link2, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { PrismMark } from "@/components/prism-mark";

const tabs = ["Comparables", "Timeline", "Lessons", "Brief"];
const stages = [
  { name: "Preparation", range: "Months 0–2", detail: "Confirm the scope and prepare the bidding documents." },
  { name: "Bidding", range: "Months 2–4", detail: "Publish the request and give bidders time to respond." },
  { name: "Evaluation", range: "Months 4–7", detail: "Review the bids against the stated criteria." },
  { name: "Contracting", range: "Months 7–9", detail: "Complete the award and sign the contract." },
];
const months = [0, 2, 4, 6, 8, 10, 12];
const samples = {
  all: {
    count: 24,
    range: "7–11 months",
    median: "9 months",
    note: "The 10-month plan is within the historical range. Use the range to check your assumptions.",
  },
  country: {
    count: 8,
    range: "8–13 months",
    median: "Not shown",
    note: "Only 8 similar packages match. Treat this wider range as weak evidence.",
  },
};

export function PackageDemo() {
  const comparablesTrigger = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState("Timeline");
  const [stage, setStage] = useState(0);
  const [sample, setSample] = useState<keyof typeof samples>("all");
  const { count, range, median, note } = samples[sample];
  const weakEvidence = sample === "country";
  const EvidenceIcon = weakEvidence ? TriangleAlert : Info;

  return (
    <Tabs.Root value={tab} onValueChange={setTab} className="demo">
      <div className="demo-heading">
        <PrismMark />
        <span>Riverbend water supply works</span>
        <span className="badge">Illustrative example</span>
      </div>
      <div className="demo-controls">
        <Tabs.List className="demo-tabs" aria-label="Package example">
          {tabs.map((tab) => <Tabs.Trigger key={tab} value={tab} ref={tab === "Comparables" ? comparablesTrigger : undefined} className="demo-tab">{tab}</Tabs.Trigger>)}
        </Tabs.List>
        {(tab === "Timeline" || tab === "Comparables") && (
          <label className="sample-filter">
            <span>Compare with</span>
            <select
              className="country-filter"
              value={sample}
              onChange={(event) => setSample(event.target.value === "country" ? "country" : "all")}
            >
              <option value="all">All sample countries</option>
              <option value="country">Same sample country</option>
            </select>
          </label>
        )}
      </div>
      <Tabs.Content className="demo-panel" value="Timeline">
        <div className="demo-summary">
          <dl className="demo-metrics" aria-live="polite">
            <div><dt>Comparable packages</dt><dd key={count}>{count}</dd></div>
            <div><dt>Historical range</dt><dd key={range}>{range}</dd></div>
            <div><dt>Median</dt><dd key={median}>{median}</dd></div>
          </dl>
          <button className="citation" type="button" onClick={() => {
            setTab("Comparables");
            comparablesTrigger.current?.focus();
          }}><Link2 /> [D1] Sample package records</button>
        </div>
        <div className="benchmark" data-sample={sample}>
          <div className="benchmark-heading">
            <h3>Plan vs. historical range</h3>
            <span>Months from start to signing</span>
          </div>
          <div className="benchmark-scale" aria-hidden="true">
            <div className="benchmark-track">
              <span className="benchmark-range" />
              <span className="benchmark-median" />
              <span className="benchmark-plan" />
            </div>
            <div className="benchmark-ticks">
              <span>0</span><span>5</span><span>10</span><span>15</span>
            </div>
          </div>
          <ul className="benchmark-legend">
            <li><span data-marker="range" /> Historical range</li>
            {!weakEvidence && <li><span data-marker="median" /> Median</li>}
            <li><span data-marker="plan" /> Sample plan · 10 months</li>
          </ul>
          <p className="benchmark-note" data-weak={weakEvidence} role="status">
            <EvidenceIcon aria-hidden="true" />
            <span>{weakEvidence && <strong>Weak evidence. </strong>}{note}</span>
          </p>
        </div>
        <div className="phase-heading">
          <h3>Sample schedule by phase</h3>
          <p>Select a phase to see what it covers.</p>
        </div>
        <div className="chart" role="group" aria-label="Illustrative schedule by phase">
          {stages.map(({ name, range }, index) => (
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
                <span className={`chart-bar chart-bar-${index}`} />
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
            <strong>{stages[stage].name} · {stages[stage].range}</strong>
            <p>{stages[stage].detail}</p>
          </div>
        </div>
      </Tabs.Content>
      <Tabs.Content className="demo-panel" value="Comparables">
        <div className="demo-text">
          <h3>Sample package records</h3>
          <p>{count} comparable packages took {range}. PRISM uses similar records to show a range of past durations and how many packages support it.</p>
          <p>Riverbend water supply works · Works · Request for bids · US$8 million</p>
          <p>These records are fictional. In PRISM, the citation would open the records behind the benchmark.</p>
        </div>
      </Tabs.Content>
      <Tabs.Content className="demo-panel" value="Lessons">
        <div className="demo-text">
          <h3>Lesson from project completion</h3>
          <p>Complete design reviews before issuing bidding documents.</p>
          <p className="source-meta">[L1] Sample completion report · p. 18 · Fictional source passage</p>
        </div>
      </Tabs.Content>
      <Tabs.Content className="demo-panel" value="Brief">
        <div className="demo-text">
          <h3>Draft planning brief</h3>
          <p>Check the 10-month plan against the historical range. Confirm design readiness before tender.</p>
          <p>The draft carries the range and its source into the specialist review.</p>
          <p>Specialist review required.</p>
        </div>
      </Tabs.Content>
    </Tabs.Root>
  );
}
