"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { journeyRequest, useJourney } from "./journey-client";
import { startingMilestones, varianceText, type Brief, type Milestone, type StepProps } from "./journey-data";
import { JourneyPanel } from "./journey-panel";
import { RatingButtons } from "./rating-buttons";
import { Status, StepDone } from "./step-controls";

type Intervention = { date: string; what: string; result: string };
type Outcome = { milestones: Milestone[]; interventions: Intervention[]; timing?: { text: string } | null; labels?: { ppsdContract?: string | null; planRowId?: string; briefVersion?: number | null } | null };
type Suggestion = { milestones: Milestone[]; notes: string[] };
const starting = ["Tender notice", "Contract award", "Contract signing", "Completion"];

export function StepOutcome({ packageId, notChecked, onChanged }: StepProps) {
  const saved = useJourney<Outcome>("packages/outcome", packageId);
  const [milestones, setMilestones] = useState<Milestone[]>(starting.map((name) => ({ name })));
  const [interventions, setInterventions] = useState<Intervention[]>([]);
  const [outcome, setOutcome] = useState<Outcome>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!saved.data) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setOutcome(saved.data); setMilestones(saved.data.milestones.length ? saved.data.milestones : milestones); setInterventions(saved.data.interventions);
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.data]);
  const [suggested, setSuggested] = useState<Suggestion>();
  const [reading, setReading] = useState<"reading" | "failed" | "done">();
  const brief = useJourney<Brief>("packages/brief", packageId);
  const fillIn = useCallback(async () => {
    setReading("reading");
    try {
      const found = await journeyRequest<Suggestion>("GET", "packages/outcome/suggestion", { id: packageId });
      setSuggested(found);
      setMilestones((now) => startingMilestones(now, found.milestones));
      setReading("done");
    } catch { setReading("failed"); }
  }, [packageId]);
  const started = useRef(false);
  useEffect(() => {
    if (!saved.empty || started.current) return;   // nothing saved yet: start from the dates the records hold
    started.current = true;
    void fillIn();
  }, [saved.empty, fillIn]);
  async function save() {
    setBusy(true); setError("");
    try {
      const body = { milestones: milestones.filter((m) => m.name.trim()).map((m) => ({ name: m.name, planned: m.planned || undefined, actual: m.actual || undefined })), interventions };
      setOutcome(await journeyRequest<Outcome>("PUT", "packages/outcome", { id: packageId, body }));
      await journeyRequest("PUT", "packages/state/8", { id: packageId, body: { status: "in_progress" } });
      onChanged();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save the outcome."); } finally { setBusy(false); }
  }
  const setM = (i: number, patch: Partial<Milestone>) => setMilestones(milestones.map((m, n) => (n === i ? { ...m, ...patch } : m)));
  const setI = (i: number, patch: Partial<Intervention>) => setInterventions(interventions.map((m, n) => (n === i ? { ...m, ...patch } : m)));
  return <JourneyPanel title="Learn from the outcome" purpose="Record what happened against what was planned, and what you did about it, so the next plan starts from evidence."
    loading={saved.loading} notChecked={notChecked} findings={[]} onDecide={async () => undefined} footer={<StepDone packageId={packageId} step={8} onChanged={onChanged} />}>
    <div className="journey-form">
      <h3>Planned against actual</h3>
      <div className="journey-note">
        {reading === "reading" ? <p role="status">Looking for the dates in the plan and the Bank&apos;s records…</p>
          : reading === "failed" ? <p role="status">The dates could not be looked up. Type them in below.</p>
          : suggested ? <p>Dates filled in from the records named under each one. Check them before you save.</p>
          : <p>These are the dates you last saved.</p>}
        {!!suggested?.notes.length && <ul>{suggested.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        <Button type="button" variant="outline" disabled={reading === "reading"} onClick={() => void fillIn()}>Fill in missing dates</Button>
      </div>
      {milestones.map((m, i) => <div key={i} className="journey-fields">
        <label>Milestone<input value={m.name} onChange={(e) => setM(i, { name: e.target.value })} /></label>
        <label>Planned<input type="date" value={m.planned ?? ""} onChange={(e) => setM(i, { planned: e.target.value, plannedSource: undefined })} />{m.plannedSource && <span className="journey-source">From {m.plannedSource}</span>}</label>
        <label>Actual<input type="date" value={m.actual ?? ""} onChange={(e) => setM(i, { actual: e.target.value, actualSource: undefined })} />{m.actualSource && <span className="journey-source">From {m.actualSource}</span>}</label>
        <p aria-label="Difference">{varianceText(outcome?.milestones.find((x) => x.name === m.name)?.varianceDays) || "Save to see the difference"}</p>
      </div>)}
      <Button type="button" variant="outline" onClick={() => setMilestones([...milestones, { name: "" }])}>Add a milestone</Button>
      <h3>What you did about it</h3>
      {interventions.map((x, i) => <div key={i} className="journey-fields">
        <label>Date<input type="date" value={x.date} onChange={(e) => setI(i, { date: e.target.value })} /></label>
        <label>What you did<input value={x.what} onChange={(e) => setI(i, { what: e.target.value })} /></label>
        <label>What came of it<input value={x.result} onChange={(e) => setI(i, { result: e.target.value })} /></label>
        <Button type="button" variant="outline" onClick={() => setInterventions(interventions.filter((_, n) => n !== i))}>Remove</Button>
      </div>)}
      <div className="journey-finding-actions">
        <Button type="button" variant="outline" onClick={() => setInterventions([...interventions, { date: "", what: "", result: "" }])}>Add an intervention</Button>
        <Button type="button" disabled={busy} onClick={() => void save()}>Save the outcome</Button>
      </div>
      <Status error={error} busy={busy} />
      {outcome && <div className="journey-note">
        <p><strong>{outcome.timing ? outcome.timing.text : "Enter the actual dates of the tender notice and the contract award to compare the time taken with the benchmark."}</strong></p>
        {outcome.labels && <p>Saved as a case for plan row {outcome.labels.planRowId}{outcome.labels.ppsdContract ? `, PPSD contract "${outcome.labels.ppsdContract}"` : ", not linked to a PPSD contract"}{outcome.labels.briefVersion ? `, signed brief version ${outcome.labels.briefVersion}` : ", no signed brief"}. Similar packages show it in step 1.</p>}
      </div>}
      {brief.data?.status === "signed" && <p>Now that the outcome is known, version {brief.data.version} of the planning brief: <RatingButtons targetKind="brief" targetId={`${packageId}#${brief.data.version}`} /></p>}
    </div>
  </JourneyPanel>;
}
