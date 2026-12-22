"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { monthYear, shorten, type ClauseComparison, type ClausePiece } from "./journey-data";

const KINDS = { changed: "Changed", missing: "Not in the document", added: "Added" } as const;
const FIRST = 10;

function Pieces({ pieces, whole }: { pieces: ClausePiece[]; whole: boolean }) {
  return <p>{(whole ? pieces : shorten(pieces)).map(([mark, text], at) => mark === "only" ? <mark key={at}>{text}</mark> : <span key={at}>{text}</span>)}</p>;
}

/** The document's fixed clauses beside the Bank's standard document: only what differs, with the words that differ marked. PRISM does not say whether a change is acceptable. */
export function ClauseDifferences({ comparison }: { comparison: ClauseComparison }) {
  const [all, setAll] = useState(false);
  const [whole, setWhole] = useState(false);
  const { standard, later, parts, differences } = comparison;
  if (!standard) return <section className="journey-clauses"><h3>Fixed clauses</h3><p>The clauses do not match any of the Bank&apos;s standard documents PRISM holds, so they were not compared.</p></section>;
  const newest = later.at(-1);
  return <section className="journey-clauses" aria-label="Fixed clauses compared with the Bank's standard document">
    <h3>Fixed clauses beside the Bank&apos;s standard document</h3>
    <p>Closest standard: <a href={standard.url} target="_blank" rel="noreferrer">{standard.title}</a>, {monthYear(standard.edition)}.
      {newest && <> There is a later edition: <a href={newest.url} target="_blank" rel="noreferrer">{newest.title}</a>, {monthYear(newest.edition)}.</>}</p>
    <ul>{parts.map((p) => <li key={p.part}>{p.name}: {p.found ? p.part === "FC" ? p.same ? "the same" : "differs" : `${p.same} of ${p.clauses} clauses are the same` : <strong>not found in the document</strong>}</li>)}
      {!parts.some((p) => p.part === "GCC") && <li>General Conditions: not compared. This standard refers to conditions published elsewhere, which PRISM does not hold.</li>}</ul>
    {differences.length === 0 ? <p role="status">No difference was found in the parts compared.</p> : <>
      <p role="status">{differences.length} difference{differences.length === 1 ? "" : "s"}. The marked words stand only on that side.</p>
      <label><input type="checkbox" checked={whole} onChange={(event) => setWhole(event.target.checked)} /> Show each paragraph in full</label>
      <ol>{(all ? differences : differences.slice(0, FIRST)).map((d, at) => <li key={at}>
        <h4>{d.part === "FC" ? d.heading : `${d.part} ${d.clause}, ${d.heading}`} · {KINDS[d.kind]}</h4>
        <div className="journey-side-by-side">
          <div><h5>Bank&apos;s standard</h5><Pieces pieces={d.standard} whole={whole} /></div>
          <div><h5>This document{d.page ? `, page ${d.page}` : ""}</h5>{d.document.length ? <Pieces pieces={d.document} whole={whole} /> : <p>This paragraph was not found.</p>}</div>
        </div>
      </li>)}</ol>
      {differences.length > FIRST && !all && <Button type="button" variant="outline" onClick={() => setAll(true)}>Show all {differences.length} differences</Button>}
    </>}
    <p className="journey-source">Standard text © The World Bank, from the linked file. The data sheet, the evaluation criteria, the requirements and the special conditions are the Borrower&apos;s own and are not compared.
      The side-by-side view goes when you leave this page; the finding stays.</p>
  </section>;
}
