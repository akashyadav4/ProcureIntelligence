"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { journeyRequest, useJourney } from "./journey-client";
import { conflictRows, fieldText, type Finding, type StepProps } from "./journey-data";
import { useFindings } from "./journey-findings";
import { JourneyPanel } from "./journey-panel";
import { Status, StepDone } from "./step-controls";

type Facts = { bidsReceived?: number; evaluationReportDate?: string; noaDate?: string; awardDate?: string; recommendedAmountUsd?: number };
type Conflict = { field: string; entered: unknown; record: unknown };

export function StepEvaluation({ packageId, notChecked, onChanged }: StepProps) {
  const saved = useJourney<Facts>("packages/evaluation", packageId);
  const { findings, setFindings, decide } = useFindings("package", packageId, 5, onChanged);
  const [f, setF] = useState({ bidsReceived: "", evaluationReportDate: "", noaDate: "", awardDate: "", recommendedAmountUsd: "" });
  const [list, setList] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const d = saved.data;
    if (d) setF({ bidsReceived: String(d.bidsReceived ?? ""), evaluationReportDate: d.evaluationReportDate ?? "", noaDate: d.noaDate ?? "", awardDate: d.awardDate ?? "", recommendedAmountUsd: String(d.recommendedAmountUsd ?? "") });   // eslint-disable-line react-hooks/set-state-in-effect
  }, [saved.data]);
  async function run() {
    setBusy(true); setError("");
    try {
      const num = (text: string) => (text.trim() ? Number(text.replace(/[,_\s]/g, "")) : undefined);
      const body = { bidsReceived: num(f.bidsReceived), evaluationReportDate: f.evaluationReportDate || undefined, noaDate: f.noaDate || undefined, awardDate: f.awardDate || undefined, recommendedAmountUsd: num(f.recommendedAmountUsd) };
      if ([body.bidsReceived, body.recommendedAmountUsd].some((v) => v !== undefined && !Number.isFinite(v))) throw new Error("Bids received and the amount must be numbers.");
      await journeyRequest("PUT", "packages/evaluation", { id: packageId, body });
      const result = await journeyRequest<{ findings: Finding[]; notChecked: string[] }>("POST", "packages/evaluation-checks", { id: packageId });
      setFindings(result.findings); setList(result.notChecked);
      await journeyRequest("PUT", "packages/state/5", { id: packageId, body: { status: "in_progress" } });
      onChanged();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not run the checks."); } finally { setBusy(false); }
  }
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  const conflicts = (findings.find((x) => x.ruleId === "R-36" && x.result === "flag")?.values.conflicts as Conflict[] | undefined) ?? [];
  const rows = conflictRows(Object.fromEntries(conflicts.map((c) => [c.field, c.entered])), Object.fromEntries(conflicts.map((c) => [c.field, c.record])));
  return <JourneyPanel title="Review the evaluation report" purpose="Check the key facts of the evaluation report: the order of the dates, the number of bids as context, and the figures against the World Bank award record."
    loading={saved.loading} notChecked={list ?? notChecked} findings={findings} onDecide={decide} footer={<StepDone packageId={packageId} step={5} onChanged={onChanged} />}>
    <p className="journey-note">PRISM never ranks bidders or makes adverse findings about them. Nothing on this page names a bidder.</p>
    <div className="journey-form">
      <div className="journey-fields">
        <label>Bids received<input value={f.bidsReceived} onChange={(e) => set({ bidsReceived: e.target.value })} /></label>
        <label>Date of the evaluation report<input type="date" value={f.evaluationReportDate} onChange={(e) => set({ evaluationReportDate: e.target.value })} /></label>
        <label>Notification of Intention to Award<input type="date" value={f.noaDate} onChange={(e) => set({ noaDate: e.target.value })} /></label>
        <label>Contract award date<input type="date" value={f.awardDate} onChange={(e) => set({ awardDate: e.target.value })} /></label>
        <label>Recommended amount (US$)<input value={f.recommendedAmountUsd} onChange={(e) => set({ recommendedAmountUsd: e.target.value })} /></label>
      </div>
      <div className="journey-finding-actions"><Button type="button" disabled={busy} onClick={() => void run()}>Save and run the checks</Button></div>
      <Status error={error} busy={busy} />
      {rows.length > 0 && <table className="journey-table" aria-label="Entered figures against the award record"><thead><tr><th>Field</th><th>You entered</th><th>Award record</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.field}><td>{fieldText(r.field, r.entered).label}</td><td>{fieldText(r.field, r.entered).value}</td><td>{fieldText(r.field, r.record).value}</td></tr>)}</tbody></table>}
    </div>
  </JourneyPanel>;
}
