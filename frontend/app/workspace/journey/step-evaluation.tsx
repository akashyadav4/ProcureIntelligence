"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { journeyRequest, journeyUpload, useJourney } from "./journey-client";
import { dateList, businessDayText, blankEvaluationForm, conflictRows, evaluationFactsToForm, evaluationFormToBody, fieldText, fillEvaluation, type EvaluationFacts, type EvaluationForm, type EvaluationReading, type Finding, type StepProps } from "./journey-data";
import { useFindings } from "./journey-findings";
import { JourneyPanel } from "./journey-panel";
import { Status, StepDone } from "./step-controls";
import { WeekendField } from "./weekend-field";

type Conflict = { field: string; entered: unknown; record: unknown };

const LABELS: Record<string, string> = { bidsReceived: "Bids received", evaluationReportDate: "Date of the report", submissionDate: "Submission deadline", openingDate: "Bid opening",
  financialOpeningDate: "Financial envelopes opened", bidValidUntil: "Bids valid until", method: "Method", reference: "Reference", recommendedAmount: "Recommended amount" };

export function StepEvaluation({ packageId, notChecked, onChanged }: StepProps) {
  const saved = useJourney<EvaluationFacts>("packages/evaluation", packageId);
  const { findings, setFindings, decide } = useFindings("package", packageId, 5, onChanged);
  const [f, setF] = useState<EvaluationForm>(blankEvaluationForm);
  const [list, setList] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [counted, setCounted] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState<EvaluationReading>();
  const [readBusy, setReadBusy] = useState(false);
  const [readNote, setReadNote] = useState("");
  useEffect(() => {
    const facts = saved.data;
    if (facts) setF((now) => evaluationFactsToForm(now, facts));   // eslint-disable-line react-hooks/set-state-in-effect
  }, [saved.data]);

  /** Read the file the specialist chose and fill in what it states. Nothing is saved until the checks run. */
  async function read(file: File) {
    setReadBusy(true); setReadNote("");
    try {
      const found = await journeyUpload<EvaluationReading>("packages/evaluation-reading", packageId, file);
      setReading(found);
      setF((now) => fillEvaluation(now, found.entry));
    } catch (failure) {
      setReadNote(`The evaluation report could not be read: ${failure instanceof Error ? failure.message : "try again"}.`);
    } finally { setReadBusy(false); }
  }

  async function run() {
    setBusy(true); setError("");
    try {
      setCounted((await journeyRequest<{ businessDays: string }>("PUT", "packages/evaluation", { id: packageId, body: evaluationFormToBody(f) })).businessDays);
      const result = await journeyRequest<{ findings: Finding[]; notChecked: string[] }>("POST", "packages/evaluation-checks", { id: packageId });
      setFindings(result.findings); setList(result.notChecked);
      await journeyRequest("PUT", "packages/state/5", { id: packageId, body: { status: "in_progress" } });
      onChanged();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not run the checks."); } finally { setBusy(false); }
  }
  const set = (patch: Partial<EvaluationForm>) => { setCounted(""); setF({ ...f, ...patch }); };
  const conflicts = (findings.find((x) => x.ruleId === "R-36" && x.result === "flag")?.values.conflicts as Conflict[] | undefined) ?? [];
  const rows = conflictRows(Object.fromEntries(conflicts.map((c) => [c.field, c.entered])), Object.fromEntries(conflicts.map((c) => [c.field, c.record])));
  return <JourneyPanel title="Review the evaluation report" purpose="Read the key facts of the evaluation report and check them: the dates, the openings and the bid validity, the bidding document, and the figures against the World Bank award record."
    loading={saved.loading} notChecked={list ?? notChecked} findings={findings} onDecide={decide} footer={<StepDone packageId={packageId} step={5} onChanged={onChanged} />}>
    <p className="journey-note">PRISM never ranks bidders or makes adverse findings about them. Nothing on this page names a bidder.</p>
    <div className="journey-note">
      <label>Fill in from the evaluation report (PDF or Word)<input type="file" accept=".pdf,.docx,.txt" disabled={readBusy} onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void read(file);
      }} /></label>
      <p>The file is read on the PRISM server and not kept. No AI model is used, and no bidder&apos;s name is taken from it.</p>
      {readBusy && <p role="status">Reading the file…</p>}
      {readNote && <p role="alert">{readNote}</p>}
      {reading && !readBusy && <>
        <p role="status">Filled in from {reading.source.title}. Check each value before you run the checks.</p>
        {!reading.isEvaluationReport && <p role="alert"><strong>This file does not look like an evaluation report.</strong> Check that it is the right one.</p>}
        {reading.warnings?.map((warning) => <p key={warning} role="alert"><strong>{warning}</strong></p>)}
        <Button type="button" variant="outline" onClick={() => setF((now) => fillEvaluation(now, reading.entry))}>Put the report&apos;s values back</Button>
        {reading.missing.length > 0 && <details open><summary>What to check or add yourself</summary><ul>{reading.missing.map((m) => <li key={m}>{m}</li>)}</ul></details>}
        {reading.words.length > 0 && <details><summary>The words each value came from</summary><ul>{reading.words.map((w) => <li key={w.field}>{LABELS[w.field] ?? w.field}: <q>{w.text}</q>{w.page ? ` (page ${w.page})` : ""}</li>)}</ul></details>}
      </>}
    </div>
    <div className="journey-form">
      <div className="journey-fields">
        <label>Bids received<input inputMode="numeric" value={f.bidsReceived} onChange={(e) => set({ bidsReceived: e.target.value })} /></label>
        <label>Bid submission deadline<input type="date" value={f.submissionDate} onChange={(e) => set({ submissionDate: e.target.value })} /></label>
        <label>Bid opening<input type="date" value={f.openingDate} onChange={(e) => set({ openingDate: e.target.value })} /></label>
        <label>Technical results given to bidders (two envelopes)<input type="date" value={f.technicalResultsDate} onChange={(e) => set({ technicalResultsDate: e.target.value })} /></label>
        <label>Financial envelopes opened (two envelopes)<input type="date" value={f.financialOpeningDate} onChange={(e) => set({ financialOpeningDate: e.target.value })} /></label>
        <label>Bids valid until<input type="date" value={f.bidValidUntil} onChange={(e) => set({ bidValidUntil: e.target.value })} /></label>
        <label>Date of the evaluation report<input type="date" value={f.evaluationReportDate} onChange={(e) => set({ evaluationReportDate: e.target.value })} /></label>
        <label>Notification of Intention to Award<input type="date" value={f.noaDate} onChange={(e) => set({ noaDate: e.target.value })} /></label>
        <label>Contract award date<input type="date" value={f.awardDate} onChange={(e) => set({ awardDate: e.target.value })} /></label>
        <label>Recommended amount<input inputMode="decimal" value={f.recommendedAmount} onChange={(e) => set({ recommendedAmount: e.target.value })} /></label>
        <label>Currency of the amount (USD, KES…)<input maxLength={3} value={f.recommendedCurrency} onChange={(e) => set({ recommendedCurrency: e.target.value })} /></label>
        <label>Method in the report<input value={f.method} onChange={(e) => set({ method: e.target.value })} /></label>
        <label>Reference in the report<input value={f.reference} onChange={(e) => set({ reference: e.target.value })} /></label>
        <WeekendField value={f.weekend} onChange={(weekend) => set({ weekend })} />
        <label>Borrower public holidays (dates, YYYY-MM-DD)<input value={f.holidays} onChange={(e) => set({ holidays: e.target.value })} /></label>
      </div>
      <p className="journey-note">{counted || businessDayText(dateList(f.holidays), f.weekend)}</p>
      <div className="journey-finding-actions"><Button type="button" disabled={busy || readBusy} onClick={() => void run()}>Save and run the checks</Button></div>
      <Status error={error} busy={busy} />
      {rows.length > 0 && <table className="journey-table" aria-label="Entered figures against the award record"><thead><tr><th>Field</th><th>You entered</th><th>Award record</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.field}><td>{fieldText(r.field, r.entered).label}</td><td>{fieldText(r.field, r.entered).value}</td><td>{fieldText(r.field, r.record).value}</td></tr>)}</tbody></table>}
    </div>
  </JourneyPanel>;
}
