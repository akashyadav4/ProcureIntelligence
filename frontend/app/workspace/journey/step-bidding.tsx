"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ClauseDifferences } from "./clause-differences";
import { journeyRequest, journeyUpload, useJourney } from "./journey-client";
import { biddingEntryToForm, biddingFormToBody, blankBiddingForm, businessDayText, dateList, fillBidding, type BiddingEntry, type BiddingForm, type BiddingReading, type Finding, type StepProps } from "./journey-data";
import { useFindings } from "./journey-findings";
import { JourneyPanel } from "./journey-panel";
import { Status, StepDone } from "./step-controls";
import { WeekendField } from "./weekend-field";

const LABELS: Record<string, string> = { method: "Method", competition: "Competition", envelopes: "Envelopes", ratedCriteria: "Rated Criteria", ratedCriteriaWeightPercent: "Weighting",
  noticeDate: "Date of issue", submissionDate: "Submission deadline", reference: "Reference" };

export function StepBidding({ packageId, method, notChecked, onChanged }: StepProps) {
  const { findings, setFindings, decide } = useFindings("package", packageId, 4, onChanged);
  const [f, setF] = useState<BiddingForm>(() => blankBiddingForm(method ?? ""));
  const saved = useJourney<{ entry: BiddingEntry }>("packages/entries/4", packageId);
  useEffect(() => {
    const entry = saved.data?.entry;
    if (entry) setF((now) => biddingEntryToForm(now, entry));   // eslint-disable-line react-hooks/set-state-in-effect
  }, [saved.data]);
  const [list, setList] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [counted, setCounted] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState<BiddingReading>();
  const [readBusy, setReadBusy] = useState(false);
  const [readNote, setReadNote] = useState("");

  /** Read the file the specialist chose and fill in what it states. Nothing is saved until the checks run. */
  async function read(file: File) {
    setReadBusy(true); setReadNote("");
    try {
      const found = await journeyUpload<BiddingReading>("packages/bidding-reading", packageId, file);
      setReading(found);
      setF((now) => fillBidding(now, found));
    } catch (failure) {
      setReadNote(`The bidding document could not be read: ${failure instanceof Error ? failure.message : "try again"}.`);
    } finally { setReadBusy(false); }
  }

  async function run() {
    setBusy(true); setError("");
    try {
      const result = await journeyRequest<{ findings: Finding[]; notChecked: string[]; businessDays: string }>("POST", "packages/bidding-checks", { id: packageId, body: biddingFormToBody(f) });
      setCounted(result.businessDays);
      setFindings(result.findings); setList(result.notChecked);
      await journeyRequest("PUT", "packages/state/4", { id: packageId, body: { status: "in_progress" } });
      onChanged();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not run the checks."); } finally { setBusy(false); }
  }
  const set = (patch: Partial<BiddingForm>) => { setCounted(""); setF({ ...f, ...patch }); };
  return <JourneyPanel title="Prior review of bidding documents" purpose="Read the bidding document, check its key facts against the rules, the plan and the PPSD, and see where its fixed clauses differ from the Bank's standard document. Whether a difference is acceptable is for you and the Bank."
    loading={saved.loading} notChecked={list ?? notChecked} findings={findings} onDecide={decide} footer={<StepDone packageId={packageId} step={4} onChanged={onChanged} />}>
    <div className="journey-note">
      <label>Fill in from the bidding document (PDF or Word)<input type="file" accept=".pdf,.docx,.txt" disabled={readBusy} onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void read(file);
      }} /></label>
      <p>The file is read on the PRISM server and not kept. No AI model is used.</p>
      {readBusy && <p role="status">Reading the file…</p>}
      {readNote && <p role="alert">{readNote}</p>}
      {reading && !readBusy && <>
        <p role="status">Filled in from {reading.source.title}. Check each value before you run the checks.</p>
        {!reading.isBiddingDocument && <p role="alert"><strong>This file does not look like a bidding document.</strong> Check that it is the right one.</p>}
        {reading.warnings?.map((warning) => <p key={warning} role="alert"><strong>{warning}</strong></p>)}
        <Button type="button" variant="outline" onClick={() => setF((now) => fillBidding(now, reading))}>Put the document&apos;s values back</Button>
        {reading.missing.length > 0 && <details open><summary>What to check or add yourself</summary><ul>{reading.missing.map((m) => <li key={m}>{m}</li>)}</ul></details>}
        {reading.words.length > 0 && <details><summary>The words each value came from</summary><ul>{reading.words.map((w) => <li key={w.field}>{LABELS[w.field] ?? w.field}: <q>{w.text}</q>{w.page ? ` (page ${w.page})` : ""}</li>)}</ul></details>}
      </>}
    </div>
    {reading && !readBusy && <ClauseDifferences comparison={reading.clauses} />}
    <div className="journey-form">
      <div className="journey-fields">
        <label>Competition<select value={f.competition} onChange={(e) => set({ competition: e.target.value })}><option value="">Not stated</option><option value="international">Open international</option><option value="national">National</option><option value="limited">Limited</option><option value="direct">Direct</option></select></label>
        <label>Date the notice is published<input type="date" value={f.noticeDate} onChange={(e) => set({ noticeDate: e.target.value })} /></label>
        <label>Bid submission deadline<input type="date" value={f.submissionDate} onChange={(e) => set({ submissionDate: e.target.value })} /></label>
        <label>Method in the bidding document<input value={f.method} onChange={(e) => set({ method: e.target.value })} /></label>
        <label>Method in the plan<input value={f.planMethod} onChange={(e) => set({ planMethod: e.target.value })} /></label>
        <label>Envelopes<select value={f.envelopes} onChange={(e) => set({ envelopes: e.target.value })}><option value="">Not stated</option><option value="single">Single</option><option value="two">Two</option></select></label>
        <label>Rated Criteria<select value={f.ratedCriteria} onChange={(e) => set({ ratedCriteria: e.target.value as BiddingForm["ratedCriteria"] })}><option value="">Not stated</option><option value="yes">Used</option><option value="no">Not used</option></select></label>
        {f.ratedCriteria === "yes" && <label>Rated Criteria weighting (%)<input inputMode="decimal" value={f.ratedCriteriaWeightPercent} onChange={(e) => set({ ratedCriteriaWeightPercent: e.target.value })} /></label>}
        <label>Reference in the bidding document<input value={f.reference} onChange={(e) => set({ reference: e.target.value })} /></label>
        <WeekendField value={f.weekend} onChange={(weekend) => set({ weekend })} />
        <label>Borrower public holidays (dates, YYYY-MM-DD)<input value={f.holidays} onChange={(e) => set({ holidays: e.target.value })} /></label>
      </div>
      <label><input type="checkbox" checked={f.agreedShorterWithBank} onChange={(e) => set({ agreedShorterWithBank: e.target.checked })} /> A shorter bidding period was agreed with the Bank</label>
      <p className="journey-note">{counted || businessDayText(dateList(f.holidays), f.weekend)}</p>
      <div className="journey-finding-actions"><Button type="button" disabled={busy || readBusy} onClick={() => void run()}>Run the checks</Button></div>
      <Status error={error} busy={busy} />
    </div>
  </JourneyPanel>;
}
