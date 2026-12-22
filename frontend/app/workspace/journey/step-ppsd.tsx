"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { journeyRequest, useJourney } from "./journey-client";
import { blankPpsdForm, ppsdFormToBody, ppsdRecordToForm, type Finding, type PpsdForm, type StepProps } from "./journey-data";
import { useFindings } from "./journey-findings";
import { JourneyPanel } from "./journey-panel";
import { PpsdFormFields } from "./ppsd-form";
import { Status, StepDone } from "./step-controls";

export function StepPpsd({ packageId, projectId, notChecked, onChanged }: StepProps) {
  const saved = useJourney<object>("projects/ppsd", projectId);
  const { findings, setFindings, decide } = useFindings("project", projectId, 2, onChanged);
  const [form, setForm] = useState<PpsdForm>(blankPpsdForm);
  const [loadedVersion, setLoadedVersion] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const version = (saved.data as { version?: number } | undefined)?.version;
  useEffect(() => {
    if (saved.data && version !== loadedVersion) { setForm(ppsdRecordToForm(saved.data)); setLoadedVersion(version); }   // eslint-disable-line react-hooks/set-state-in-effect
  }, [saved.data, version, loadedVersion]);

  async function saveAndCheck() {
    setBusy(true); setError(""); setMessage("");
    try {
      const body = ppsdFormToBody(form);
      const record = await journeyRequest<{ version: number }>("PUT", "projects/ppsd", { id: projectId, body });
      const result = await journeyRequest<{ findings: Finding[] }>("POST", "projects/ppsd-checks", { id: projectId });
      setFindings(result.findings);
      await journeyRequest("PUT", "packages/state/2", { id: packageId, body: { status: "in_progress" } });
      setMessage(`Saved as version ${record.version}. ${result.findings.length} checks ran.`);
      saved.reload(); onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the PPSD record.");
    } finally { setBusy(false); }
  }

  const routes = findings.filter((f) => ["R-01", "R-02", "R-03"].includes(f.ruleId));
  const oprc = routes.filter((f) => f.ruleId === "R-03" && f.result === "flag");
  return <JourneyPanel title="Review the PPSD" purpose="Record what the strategy decided, with the words it came from, and see which review route each contract takes."
    loading={saved.loading} notChecked={notChecked} findings={findings} onDecide={decide} footer={<StepDone packageId={packageId} step={2} onChanged={onChanged} />}>
    <p className="journey-note">{saved.empty ? "No PPSD record yet for this project." : version ? `Editing from version ${version}. Saving makes a new version; earlier ones stay.` : "Loading the saved record…"}</p>
    <PpsdFormFields form={form} onChange={setForm} />
    <div className="journey-finding-actions"><Button type="button" disabled={busy} onClick={() => void saveAndCheck()}>Save a new version and run the checks</Button></div>
    <Status error={error} busy={busy}>{message}</Status>
    {oprc.length > 0 && <div className="journey-note" role="note"><strong>OPRC level.</strong> {oprc.length} contract{oprc.length === 1 ? " is" : "s are"} at or above the OPRC threshold. The Task Team Leader
      submits the PPSD and the procurement risk rating to the Chief Procurement Officer, whose review and clearance are due within 7 Business Days of submission.</div>}
  </JourneyPanel>;
}
