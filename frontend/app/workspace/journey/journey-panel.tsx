"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useJourneyNav } from "./journey-context";
import { findingSubject, isOpen, type Finding } from "./journey-data";
import { RatingButtons } from "./rating-buttons";

const resultLabels = { pass: "Checked", flag: "Needs a look", not_checkable: "Could not check" } as const;

function FindingRow({ finding, onDecide }: { finding: Finding; onDecide: (finding: Finding, decision: "accept" | "edit" | "reject", reason: string) => Promise<void> }) {
  const [asking, setAsking] = useState<"edit" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  async function decide(decision: "accept" | "edit" | "reject") {
    setError("");
    try {
      await onDecide(finding, decision, reason);
      setAsking(null);
      setReason("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the decision.");
    }
  }
  const source = finding.source;
  return <li className="journey-finding" data-result={finding.result}>
    <div className="journey-finding-head">
      <span className="journey-badge" data-result={finding.result}>{resultLabels[finding.result]}</span>
      <code>{finding.ruleId}</code>
      {findingSubject(finding) && <strong>{findingSubject(finding)}</strong>}
      {finding.decision && <span className="journey-decided">{finding.decision === "accept" ? "Accepted" : finding.decision === "edit" ? "Edited" : "Rejected"}</span>}
    </div>
    <p>{finding.message}</p>
    {finding.action && <p className="journey-action">{finding.action}</p>}
    <p className="journey-source">{source.document}, {source.edition}, {source.paragraph}</p>
    {finding.reason && <p className="journey-reason">Your note: {finding.reason}</p>}
    {finding.result !== "pass" && <div className="journey-finding-actions">
      <Button type="button" variant="outline" onClick={() => void decide("accept")}>Accept</Button>
      <Button type="button" variant="outline" onClick={() => setAsking("edit")}>Edit</Button>
      <Button type="button" variant="outline" onClick={() => setAsking("reject")}>Reject</Button>
    </div>}
    {asking && <div className="journey-reason-box">
      <label>{asking === "edit" ? "What should the brief say instead?" : "Why do you reject this finding?"}
        <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} /></label>
      <Button type="button" disabled={!reason.trim()} onClick={() => void decide(asking)}>Save</Button>
    </div>}
    {error && <p role="alert" className="journey-error">{error}</p>}
    <RatingButtons targetKind="finding" targetId={finding.id} />
  </li>;
}

/** The frame every journey step shares: what the step is for, what was checked by rule, what is not checked yet, then the findings. */
export function JourneyPanel({ title, purpose, notChecked, findings, onDecide, children, footer, canStartBrief = true, loading = false }: {
  title: string;
  purpose: string;
  notChecked: string[];
  findings: Finding[];
  onDecide: (finding: Finding, decision: "accept" | "edit" | "reject", reason: string) => Promise<void>;
  children?: ReactNode;
  footer?: ReactNode;
  canStartBrief?: boolean;
  /** The saved values are still on their way: the form stays locked so they cannot overwrite something just typed. */
  loading?: boolean;
}) {
  const nav = useJourneyNav();
  const rules = [...new Set(findings.map((f) => f.ruleId))];
  const open = findings.filter(isOpen).length;
  const attention = findings.filter((f) => f.result !== "pass"), passed = findings.filter((f) => f.result === "pass");
  return <section className="journey-panel" aria-label={title}>
    <header><h2>{title}</h2><p>{purpose}</p></header>
    {loading && <p role="status">Loading what you entered before…</p>}
    <fieldset className="journey-body" disabled={loading}>{children}</fieldset>
    <div className="journey-frame">
      <div>
        <h3>Checked by rule</h3>
        {rules.length ? <p>{rules.join(", ")}{open ? ` · ${open} to decide` : " · all decided"}</p> : <p>Nothing has been checked yet.</p>}
      </div>
      <div>
        <h3>Not checked yet</h3>
        {notChecked.length ? <ul>{notChecked.map((item) => <li key={item}>{item}</li>)}</ul> : <p>Nothing outstanding for this step.</p>}
      </div>
    </div>
    {attention.length > 0 && <ul className="journey-findings">{attention.map((f) => <FindingRow key={f.id} finding={f} onDecide={onDecide} />)}</ul>}
    {passed.length > 0 && <details className="journey-passed" open={!attention.length && passed.length < 10}>
      <summary>{passed.length} check{passed.length === 1 ? "" : "s"} passed</summary>
      <ul className="journey-findings">{passed.map((f) => <FindingRow key={f.id} finding={f} onDecide={onDecide} />)}</ul>
    </details>}
    {footer}
    {canStartBrief && <div><Button type="button" variant="outline" onClick={() => nav.goTo(7)}>Start the planning brief from these findings</Button></div>}
    <p className="journey-disclaimer">PRISM recommends and verifies. You decide and sign.</p>
  </section>;
}
