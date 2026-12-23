"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { journeyRequest, journeyUrl, JourneyError, useJourney } from "./journey-client";
import { canSign, sourceText, type Brief, type Source, type StepProps } from "./journey-data";
import { JourneyPanel } from "./journey-panel";
import { RatingButtons } from "./rating-buttons";
import { Status } from "./step-controls";

const reports = ["documents.worldbank.org", "documents1.worldbank.org"];

/** One source in words, linked when it is a World Bank document. */
function SourceName({ source }: { source: Source }) {
  const linked = source.url && URL.canParse(source.url) && reports.includes(new URL(source.url).hostname);
  return linked ? <a href={source.url!.replace(/^http:/, "https:")} target="_blank" rel="noreferrer">{sourceText(source)}</a> : <>{sourceText(source)}</>;
}

export function StepBrief({ packageId, notChecked, onChanged }: StepProps) {
  const saved = useJourney<Brief>("packages/brief", packageId);
  const [brief, setBrief] = useState<Brief>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [blockers, setBlockers] = useState<string[]>();
  const [name, setName] = useState("");
  const [tell, setTell] = useState(true);
  const current = brief ?? saved.data;

  async function draft(body: { writeNarrative?: boolean; keepNarrative?: number[] }) {
    setBusy(true); setError(""); setBlockers(undefined);
    try { setBrief(await journeyRequest<Brief>("POST", "packages/brief", { id: packageId, body })); onChanged(); } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not draft the brief."); } finally { setBusy(false); }
  }
  async function sign() {
    if (!current) return;
    setBusy(true); setError("");
    try {
      setBrief(await journeyRequest<Brief>("POST", "packages/brief/sign", { id: packageId, body: { version: current.version, name: name.trim(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } }));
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
    <label className="journey-check"><input type="checkbox" checked={tell} onChange={(event) => setTell(event.target.checked)} /> Add a narrative: the records and findings in sentences, each with its source</label>
    <div className="journey-finding-actions"><Button type="button" disabled={busy} onClick={() => void draft({ writeNarrative: tell })}>{current?.status === "signed" ? "Make a new version" : "Draft the brief from my decisions"}</Button></div>
    <Status error={error} busy={busy} />
    {saved.empty && !current && <p className="journey-note">No brief yet. Decide your findings in the other steps, then draft the brief here.</p>}
    {current && <article aria-label={`Planning brief, version ${current.version}`}>
      <h3>Version {current.version} · {current.status === "signed" ? "signed and locked" : "draft"}</h3>
      {current.changedSince && <p className="journey-note" role="alert"><strong>{current.changedSince}</strong></p>}
      <p className="journey-source">Data cut-off {current.dataCutOff.date} · rule pack {current.dataCutOff.rulePackVersion} · PPSD record version {current.sourceCoverage.ppsdVersion ?? "none"} · steps with findings: {current.sourceCoverage.stepsWithFindings.join(", ") || "none"}</p>
      {current.narrative.length > 0 && <section className="journey-narrative" aria-label="Narrative"><h4>Narrative</h4>
        <ol>{current.narrative.map((n, i) => <li key={n.text}><p>{n.text}</p>
          <p className="journey-source">Source: {n.sources.map((s, j) => <span key={j}>{j > 0 && "; "}<SourceName source={s} /></span>)}
            {current.status === "draft" && <> <button type="button" disabled={busy} aria-label={`Take out sentence ${i + 1}`} onClick={() => void draft({ keepNarrative: current.narrative.map((_, k) => k).filter((k) => k !== i) })}>Take out</button></>}</p></li>)}</ol>
        {current.narrativeNote && <p className="journey-source">{current.narrativeNote}</p>}
      </section>}
      <h4>What you confirmed</h4>
      {current.lines.length ? <ul>{current.lines.map((l, i) => <li key={i}>{l.text} <span className="journey-source">Source: <SourceName source={l.source} /></span></li>)}</ul> : <p>No confirmed findings yet.</p>}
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
