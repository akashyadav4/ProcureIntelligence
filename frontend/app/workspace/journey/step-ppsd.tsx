"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { JourneyError, journeyRequest, journeyUpload, useJourney } from "./journey-client";
import { blankPpsdForm, fillPpsd, ppsdFormToBody, ppsdRecordToForm, type Finding, type PpsdForm, type PpsdReading, type StepProps } from "./journey-data";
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

  const [reading, setReading] = useState<PpsdReading>();
  const [readState, setReadState] = useState<"published" | "file" | undefined>();
  const [readNote, setReadNote] = useState("");

  /** Read the published PPSD, or a file: fill the blanks, or for a file the specialist chose, everything it gives. Nothing is saved. */
  const read = useCallback(async (file?: File) => {
    setReadState(file ? "file" : "published"); setReadNote("");
    try {
      const found = file ? await journeyUpload<PpsdReading>("projects/ppsd-reading", projectId, file) : await journeyRequest<PpsdReading>("GET", "projects/ppsd-reading", { id: projectId });
      setReading(found);
      setForm((now) => fillPpsd(now, found, !!file));
    } catch (failure) {
      setReadNote(!file && failure instanceof JourneyError && failure.status === 404 ? "No published PPSD was found for this project. Upload the file, or type the values in."
        : `The PPSD could not be read: ${failure instanceof Error ? failure.message : "try again"}.`);
    } finally { setReadState(undefined); }
  }, [projectId]);
  const started = useRef(false);
  useEffect(() => {
    if (!saved.empty || started.current) return;   // nothing saved yet: look for a published PPSD
    started.current = true;
    void read();
  }, [saved.empty, read]);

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
    <div className="journey-note">
      <label>Fill in from a PPSD file (PDF or Word)<input type="file" accept=".pdf,.docx,.txt" disabled={!!readState} onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void read(file);
      }} /></label>
      <p>The file is read on the PRISM server and not kept. No AI model is used.</p>
      {readState && <p role="status">{readState === "file" ? "Reading the file…" : "Looking for a published PPSD…"}</p>}
      {readNote && <p role="status">{readNote}</p>}
      {reading && !readState && <>
        <p role="status">Filled in from {reading.source.url ? <a href={reading.source.url} target="_blank" rel="noreferrer">the PPSD published with the plan of {reading.source.date}</a> : reading.source.title}. Check each value before you save.</p>
        {!reading.isPpsd && <p role="alert"><strong>This file does not look like a PPSD.</strong> Check that it is the right one.</p>}
        {reading.warnings?.map((warning) => <p key={warning} role="alert"><strong>{warning}</strong></p>)}
        <Button type="button" variant="outline" onClick={() => setForm((now) => fillPpsd(now, reading, true))}>Put the document&apos;s values back</Button>
        {reading.missing.length > 0 && <details open><summary>What to check or add yourself</summary><ul>{reading.missing.map((m) => <li key={m}>{m}</li>)}</ul></details>}
      </>}
    </div>
    <PpsdFormFields form={form} passages={reading?.passages} onChange={setForm} />
    <div className="journey-finding-actions"><Button type="button" disabled={busy} onClick={() => void saveAndCheck()}>Save a new version and run the checks</Button></div>
    <Status error={error} busy={busy}>{message}</Status>
    {oprc.length > 0 && <div className="journey-note" role="note"><strong>OPRC level.</strong> {oprc.length} contract{oprc.length === 1 ? " is" : "s are"} at or above the OPRC threshold. The Task Team Leader
      submits the PPSD and the procurement risk rating to the Chief Procurement Officer, whose review and clearance are due within 7 Business Days of submission.</div>}
  </JourneyPanel>;
}
