"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { journeyRequest, useJourney } from "./journey-client";
import { awardRows, businessDayText, dateList, type AwardTimeline, type Finding, type StepProps } from "./journey-data";
import { useFindings } from "./journey-findings";
import { JourneyPanel } from "./journey-panel";
import { Status, StepDone } from "./step-controls";
import { WeekendField } from "./weekend-field";

type Complaint = { date: string; from: string; summary: string; status: "open" | "resolved" };
type Result = { record: Record<string, unknown>; timeline: AwardTimeline & { findings: Finding[]; businessDays: string; notChecked: string[] } };
const dates = dateList;

export function StepAward({ packageId, notChecked, onChanged }: StepProps) {
  const saved = useJourney<Result>("packages/award", packageId);
  const { findings, setFindings, decide } = useFindings("package", packageId, 6, onChanged);
  const [f, setF] = useState({ notificationDate: "", awardNotifiedDate: "", contractAwardDate: "", canPublishedDate: "", debriefRequested: "", delayed: "", holidays: "", weekend: "", reason: "" });
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [timeline, setTimeline] = useState<Result["timeline"]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const r = saved.data?.record as Record<string, string | string[] | Complaint[]> | undefined;
    if (!r) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setF({ notificationDate: String(r.notificationDate ?? ""), awardNotifiedDate: String(r.awardNotifiedDate ?? ""), contractAwardDate: String(r.contractAwardDate ?? ""), canPublishedDate: String(r.canPublishedDate ?? ""),
      debriefRequested: String(r.debriefRequested ?? ""), delayed: ((r.delayedDebriefs as string[]) ?? []).join(", "), holidays: ((r.holidays as string[]) ?? []).join(", "), weekend: String(r.weekend ?? ""), reason: String(r.noStandstillReason ?? "") });
    setComplaints((r.complaints as Complaint[]) ?? []);
    setTimeline(saved.data?.timeline);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [saved.data]);
  async function run() {
    setBusy(true); setError("");
    try {
      const body = { notificationDate: f.notificationDate, awardNotifiedDate: f.awardNotifiedDate || undefined, contractAwardDate: f.contractAwardDate || undefined, canPublishedDate: f.canPublishedDate || undefined,
        debriefRequested: f.debriefRequested || undefined, delayedDebriefs: dates(f.delayed), noStandstillReason: f.reason || undefined, holidays: dates(f.holidays), weekend: f.weekend || undefined, complaints };
      const result = await journeyRequest<Result>("PUT", "packages/award", { id: packageId, body });
      setTimeline(result.timeline); setFindings(result.timeline.findings);
      await journeyRequest("PUT", "packages/state/6", { id: packageId, body: { status: "in_progress" } });
      onChanged();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save the award record."); } finally { setBusy(false); }
  }
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  const setComplaint = (i: number, patch: Partial<Complaint>) => setComplaints(complaints.map((c, n) => (n === i ? { ...c, ...patch } : c)));
  return <JourneyPanel title="Award, standstill and complaints" purpose="From the Notification of Intention to Award, work out the standstill, debrief and Contract Award Notice dates, and keep the complaints in one place."
    loading={saved.loading} notChecked={timeline?.notChecked ?? notChecked} findings={findings} onDecide={decide} footer={<StepDone packageId={packageId} step={6} onChanged={onChanged} />}>
    <div className="journey-form">
      <div className="journey-fields">
        <label>Notification of Intention to Award sent<input type="date" value={f.notificationDate} onChange={(e) => set({ notificationDate: e.target.value })} /></label>
        <label>Successful bidder notified<input type="date" value={f.awardNotifiedDate} onChange={(e) => set({ awardNotifiedDate: e.target.value })} /></label>
        <label>Contract award date (planned or actual)<input type="date" value={f.contractAwardDate} onChange={(e) => set({ contractAwardDate: e.target.value })} /></label>
        <label>Contract Award Notice published<input type="date" value={f.canPublishedDate} onChange={(e) => set({ canPublishedDate: e.target.value })} /></label>
        <label>Debrief requested on<input type="date" value={f.debriefRequested} onChange={(e) => set({ debriefRequested: e.target.value })} /></label>
        <label>Delayed debriefs given on (dates, YYYY-MM-DD)<input value={f.delayed} onChange={(e) => set({ delayed: e.target.value })} /></label>
        <label>No standstill because<select value={f.reason} onChange={(e) => set({ reason: e.target.value })}><option value="">A standstill applies</option><option value="single_bid">Single bid in an open process</option><option value="direct_selection">Direct selection</option><option value="framework_call_off">Framework agreement call-off</option><option value="emergency">Emergency situation</option></select></label>
        <WeekendField value={f.weekend} onChange={(weekend) => set({ weekend })} />
        <label>Borrower public holidays (dates, YYYY-MM-DD)<input value={f.holidays} onChange={(e) => set({ holidays: e.target.value })} /></label>
      </div>
      <p className="journey-note">{timeline?.businessDays ?? businessDayText(dates(f.holidays), f.weekend)}</p>
      <h3>Complaints</h3>
      {complaints.map((c, i) => <div key={i} className="journey-fields">
        <label>Date<input type="date" value={c.date} onChange={(e) => setComplaint(i, { date: e.target.value })} /></label>
        <label>From<input value={c.from} onChange={(e) => setComplaint(i, { from: e.target.value })} /></label>
        <label>Summary<input value={c.summary} onChange={(e) => setComplaint(i, { summary: e.target.value })} /></label>
        <label>Status<select value={c.status} onChange={(e) => setComplaint(i, { status: e.target.value as Complaint["status"] })}><option value="open">Open</option><option value="resolved">Resolved</option></select></label>
        <Button type="button" variant="outline" onClick={() => setComplaints(complaints.filter((_, n) => n !== i))}>Remove</Button>
      </div>)}
      <div className="journey-finding-actions">
        <Button type="button" variant="outline" onClick={() => setComplaints([...complaints, { date: "", from: "", summary: "", status: "open" }])}>Add a complaint</Button>
        <Button type="button" disabled={busy || !f.notificationDate} onClick={() => void run()}>Save and work out the dates</Button>
      </div>
      <Status error={error} busy={busy} />
      {timeline && <table className="journey-table" aria-label="Award deadlines"><thead><tr><th>Date</th><th>What</th><th>Rule</th></tr></thead>
        <tbody>{awardRows(timeline).map((r) => <tr key={r.label}><td>{r.date}</td><td>{r.label}</td><td>{r.rule}</td></tr>)}</tbody></table>}
      {complaints.some((c) => c.status === "open") && <p className="journey-note">An open complaint stops the award until it is resolved.</p>}
    </div>
  </JourneyPanel>;
}
