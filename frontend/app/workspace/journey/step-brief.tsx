"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { journeyRequest, journeyUrl, JourneyError, useJourney } from "./journey-client";
import { canSign, type Brief, type StepProps } from "./journey-data";
import { JourneyPanel } from "./journey-panel";
import { RatingButtons } from "./rating-buttons";
import { Status } from "./step-controls";

function where(source: Brief["lines"][number]["source"]) {
  return source.recordId ?? [source.document, source.edition, source.paragraph].filter(Boolean).join(", ");
}

export function StepBrief({ packageId, notChecked, onChanged }: StepProps) {
  const saved = useJourney<Brief>("packages/brief", packageId);
  const [brief, setBrief] = useState<Brief>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [blockers, setBlockers] = useState<string[]>();
  const [name, setName] = useState("");
  const current = brief ?? saved.data;

  async function draft() {
    setBusy(true); setError(""); setBlockers(undefined);
    try { setBrief(await journeyRequest<Brief>("POST", "packages/brief", { id: packageId, body: {} })); onChanged(); } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not draft the brief."); } finally { setBusy(false); }
  }
  async function sign() {
    if (!current) return;
    setBusy(true); setError("");
    try {
      setBrief(await journeyRequest<Brief>("POST", "packages/brief/sign", { id: packageId, body: { version: current.version, name: name.trim() } }));
      await journeyRequest("PUT", "packages/state/7", { id: packageId, body: { status: "done" } });
      onChanged();
    } catch (failure) {
      if (failure instanceof JourneyError && failure.status === 409) setBlockers((failure.body as { blockers?: string[] }).blockers ?? [failure.message]);
      else setError(failure instanceof Error ? failure.message : "Could not sign the brief.");
    } finally { setBusy(false); }
  }
  const stand = blockers ?? current?.blockers ?? [];
  return <JourneyPanel title="Sign the planning brief" purpose="A brief of what you confirmed, each line with its source. Signing records that you confirmed it and locks that version."
    notChecked={notChecked} findings={[]} onDecide={async () => undefined} canStartBrief={false}>
    <div className="journey-finding-actions"><Button type="button" disabled={busy} onClick={() => void draft()}>{current?.status === "signed" ? "Make a new version" : "Draft the brief from my decisions"}</Button></div>
    <Status error={error} busy={busy} />
    {saved.empty && !current && <p className="journey-note">No brief yet. Decide your findings in the other steps, then draft the brief here.</p>}
    {current && <article aria-label={`Planning brief, version ${current.version}`}>
      <h3>Version {current.version} · {current.status === "signed" ? "signed and locked" : "draft"}</h3>
      <p className="journey-source">Data cut-off {current.dataCutOff.date} · rule pack {current.dataCutOff.rulePackVersion} · PPSD record version {current.sourceCoverage.ppsdVersion ?? "none"} · steps with findings: {current.sourceCoverage.stepsWithFindings.join(", ") || "none"}</p>
      {current.lines.length ? <ul>{current.lines.map((l, i) => <li key={i}>{l.text} <span className="journey-source">Source: {where(l.source)}</span></li>)}</ul> : <p>No confirmed findings yet.</p>}
      {current.narrative.length > 0 && <><h4>Narrative</h4><ul>{current.narrative.map((n) => <li key={n.text}>{n.text} <span className="journey-source">Source: {n.source.recordId ?? n.source.document}</span></li>)}</ul></>}
      <h4>Not checked</h4>
      <ul>{Object.entries(current.sourceCoverage.notChecked).flatMap(([step, items]) => items.map((item) => <li key={step + item}>Step {step}: {item}</li>))}</ul>
      {current.status === "signed" ? <p className="journey-note" role="status">{current.signatureLabel}</p> : <>
        {stand.length > 0 && <div className="journey-note" role="alert"><strong>Not ready to sign:</strong><ul>{stand.map((b) => <li key={b}>{b}</li>)}</ul></div>}
        <label>Your name, as it will appear on the signature<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" /></label>
        <div className="journey-finding-actions"><Button type="button" disabled={busy || !canSign(stand, name)} onClick={() => void sign()}>Sign this version</Button></div>
      </>}
      <div className="journey-finding-actions">
        <Button type="button" variant="outline" onClick={() => { window.location.href = journeyUrl("packages/brief/export", packageId, { version: String(current.version) }); }}>Download as Word</Button>
        <RatingButtons targetKind="brief" targetId={`${packageId}#${current.version}`} />
      </div>
    </article>}
  </JourneyPanel>;
}
