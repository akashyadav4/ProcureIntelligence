"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { journeyRequest, useJourney } from "./journey-client";
import { businessDayText, dateList, type Finding, type StepProps } from "./journey-data";
import { useFindings } from "./journey-findings";
import { JourneyPanel } from "./journey-panel";
import { Status, StepDone } from "./step-controls";

export function StepBidding({ packageId, method, notChecked, onChanged }: StepProps) {
  const { findings, setFindings, decide } = useFindings("package", packageId, 4, onChanged);
  const [f, setF] = useState({ competition: "international", noticeDate: "", submissionDate: "", method: method ?? "", planMethod: "", ratedCriteria: false, envelopes: "", agreedShorterWithBank: false, holidays: "" });
  const saved = useJourney<{ entry: Partial<Omit<typeof f, "holidays">> & { holidays?: string[] } }>("packages/entries/4", packageId);
  useEffect(() => {
    const entry = saved.data?.entry;
    if (entry) setF((now) => ({ ...now, ...entry, holidays: (entry.holidays ?? []).join(", ") }));   // eslint-disable-line react-hooks/set-state-in-effect
  }, [saved.data]);
  const [list, setList] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    setBusy(true); setError("");
    try {
      const body = { competition: f.competition, noticeDate: f.noticeDate || undefined, submissionDate: f.submissionDate || undefined, method: f.method || undefined,
        planMethod: f.planMethod || undefined, ratedCriteria: f.ratedCriteria, envelopes: f.envelopes || undefined, agreedShorterWithBank: f.agreedShorterWithBank, holidays: dateList(f.holidays) };
      const result = await journeyRequest<{ findings: Finding[]; notChecked: string[] }>("POST", "packages/bidding-checks", { id: packageId, body });
      setFindings(result.findings); setList(result.notChecked);
      await journeyRequest("PUT", "packages/state/4", { id: packageId, body: { status: "in_progress" } });
      onChanged();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not run the checks."); } finally { setBusy(false); }
  }
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  return <JourneyPanel title="Prior review of bidding documents" purpose="Check the facts of a bidding document that need only dates and a few answers. PRISM does not read the document's clauses yet."
    loading={saved.loading} notChecked={list ?? notChecked} findings={findings} onDecide={decide} footer={<StepDone packageId={packageId} step={4} onChanged={onChanged} />}>
    <div className="journey-form">
      <div className="journey-fields">
        <label>Competition<select value={f.competition} onChange={(e) => set({ competition: e.target.value })}><option value="international">Open international</option><option value="national">National</option><option value="limited">Limited</option><option value="direct">Direct</option></select></label>
        <label>Date the notice is published<input type="date" value={f.noticeDate} onChange={(e) => set({ noticeDate: e.target.value })} /></label>
        <label>Bid submission deadline<input type="date" value={f.submissionDate} onChange={(e) => set({ submissionDate: e.target.value })} /></label>
        <label>Method in the bidding document<input value={f.method} onChange={(e) => set({ method: e.target.value })} /></label>
        <label>Method in the plan<input value={f.planMethod} onChange={(e) => set({ planMethod: e.target.value })} /></label>
        <label>Envelopes<select value={f.envelopes} onChange={(e) => set({ envelopes: e.target.value })}><option value="">Not stated</option><option value="single">Single</option><option value="two">Two</option></select></label>
        <label>Borrower public holidays (dates, YYYY-MM-DD)<input value={f.holidays} onChange={(e) => set({ holidays: e.target.value })} /></label>
      </div>
      <label><input type="checkbox" checked={f.ratedCriteria} onChange={(e) => set({ ratedCriteria: e.target.checked })} /> Rated Criteria are used</label>
      <label><input type="checkbox" checked={f.agreedShorterWithBank} onChange={(e) => set({ agreedShorterWithBank: e.target.checked })} /> A shorter bidding period was agreed with the Bank</label>
      <p className="journey-note">{businessDayText(dateList(f.holidays))}</p>
      <div className="journey-finding-actions"><Button type="button" disabled={busy} onClick={() => void run()}>Run the checks</Button></div>
      <Status error={error} busy={busy} />
    </div>
  </JourneyPanel>;
}
