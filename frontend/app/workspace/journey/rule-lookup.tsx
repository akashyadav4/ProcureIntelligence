"use client";

import { useEffect, useState } from "react";
import { useJourney } from "./journey-client";
import { findRules, groupRules, type LookupRule } from "./journey-data";

const HEADINGS = { yes: "Applies to this package", depends: "Depends: PRISM does not have the facts to say", no: "Does not apply to this package" } as const;

/** "Which rules apply here?": the paragraphs behind a step, in plain words, each with the page to open. Typing searches the rules of every step. */
export function RuleLookup({ packageId, step, method, reviewType, version }: { packageId: string; step: number; method?: string; reviewType?: string; version: number }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const { data, error, loading, reload } = useJourney<{ note: string; rules: LookupRule[] }>(open ? "packages/rules" : null, packageId, { method, reviewType });
  useEffect(() => { if (version) reload(); }, [version, reload]);   // what was entered in a step can change which rules apply
  const found = data ? findRules(data.rules, step, question) : [];
  return <details className="journey-rules" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Which rules apply here?</summary>
    <label>Search the rules of every step<input type="search" value={question} placeholder="For example: late bids, or 5.79" onChange={(event) => setQuestion(event.target.value)} /></label>
    {loading && <p role="status">Loading the rules…</p>}
    {error && <p role="alert" className="journey-error">{error}</p>}
    {data && <>
      <p role="status" className="journey-source">{found.length ? `${found.length} rule${found.length === 1 ? "" : "s"} ${question.trim() ? "found" : "for this step"}` : question.trim() ? "No rule in PRISM's list matches. That does not mean there is none: check the Regulations." : "PRISM lists no rule for this step. Type above to search the other steps."}</p>
      {groupRules(found).map((group) => <section key={group.applies}>
        <h3>{HEADINGS[group.applies]}</h3>
        <ul>{group.rules.map((r) => <li key={r.id}>
          <strong>{r.title}</strong>
          <p>{r.says}</p>
          <p className="journey-source">Applies to: {r.when}</p>
          <p className="journey-source">{r.source.document}, {r.source.edition}, {r.source.paragraph} · {r.source.url
            ? <a href={r.source.url} target="_blank" rel="noreferrer">open page {r.source.page} of the PDF</a> : `page ${r.source.page} of the PDF (no public link held)`}{r.checks.length > 0 && ` · checked by PRISM: ${r.checks.join(", ")}`}</p>
        </li>)}</ul>
      </section>)}
      <p className="journey-source">{data.note}</p>
    </>}
  </details>;
}
