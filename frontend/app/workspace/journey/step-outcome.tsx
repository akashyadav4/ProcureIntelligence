"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { journeyRequest, useJourney } from "./journey-client";
import { varianceText, type StepProps } from "./journey-data";
import { JourneyPanel } from "./journey-panel";
import { Status, StepDone } from "./step-controls";

type Milestone = { name: string; planned?: string; actual?: string; varianceDays?: number | null };
type Intervention = { date: string; what: string; result: string };
type Outcome = { milestones: Milestone[]; interventions: Intervention[]; benchmark?: { medianDays: number; n: number; scope: string } | null };
const starting = ["Contract award", "Contract signing", "Completion"];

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
      {milestones.map((m, i) => <div key={i} className="journey-fields">
        <label>Milestone<input value={m.name} onChange={(e) => setM(i, { name: e.target.value })} /></label>
        <label>Planned<input type="date" value={m.planned ?? ""} onChange={(e) => setM(i, { planned: e.target.value })} /></label>
        <label>Actual<input type="date" value={m.actual ?? ""} onChange={(e) => setM(i, { actual: e.target.value })} /></label>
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
      {outcome?.benchmark && <p className="journey-note">Benchmark when this was saved: a median of {outcome.benchmark.medianDays} days from notice to award across {outcome.benchmark.n} comparable packages ({outcome.benchmark.scope}).</p>}
      {outcome && !outcome.benchmark && <p className="journey-note">No benchmark was available when this was saved.</p>}
    </div>
  </JourneyPanel>;
}
