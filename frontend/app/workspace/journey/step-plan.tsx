"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { journeyRequest, useJourney } from "./journey-client";
import { blankPlanForm, closestContract, fillFromPlan, planFormToRow, planRowToForm, type Finding, type PlanForm, type PlanRow, type PublishedPlanRow, type StepProps } from "./journey-data";
import { useFindings } from "./journey-findings";
import { JourneyPanel } from "./journey-panel";
import { Status, StepDone } from "./step-controls";

type Links = { links: Record<string, { ppsdContractId: string }>; unlinkedPpsdContracts: { id: string; title: string }[] };
type Ppsd = { contracts: { id: string; title: string }[] };
const dateKeys = [["notice", "Notice"], ["bidOpening", "Bid opening"], ["evaluationReport", "Evaluation report"], ["award", "Award"], ["contractSigning", "Contract signing"]] as const;

export function StepPlan({ packageId, projectId, name, method, reviewType, notChecked, onChanged }: StepProps) {
  const rowId = packageId.split("/").slice(1).join("/");
  const ppsd = useJourney<Ppsd>("projects/ppsd", projectId);
  const links = useJourney<Links>("packages/plan-links", packageId);
  const { findings, setFindings, decide } = useFindings("package", packageId, 3, onChanged);
  const [row, setRow] = useState<PlanForm>({ ...blankPlanForm(), title: name ?? "", method: method ?? "", reviewType: reviewType ?? "" });
  const [link, setLink] = useState<string>();
  const entered = useJourney<{ entry: PlanRow }>("packages/entries/3", packageId);
  const [published, setPublished] = useState<PublishedPlanRow>();
  const [reading, setReading] = useState<"reading" | "failed" | "done">();
  const [readError, setReadError] = useState("");
  useEffect(() => {
    if (entered.data?.entry) setRow(planRowToForm(entered.data.entry));   // eslint-disable-line react-hooks/set-state-in-effect
  }, [entered.data]);

  /** Read the package's row in the published plan; fill the blanks, or replace what is there when asked. */
  const readPlan = useCallback(async (replace: boolean) => {
    setReading("reading"); setReadError("");
    try {
      const found = await journeyRequest<PublishedPlanRow>("GET", "packages/plan-row", { id: packageId });
      setPublished(found);
      setRow((now) => fillFromPlan(now, found.planRow, replace));
      setReading("done");
    } catch (failure) {
      setReadError(failure instanceof Error ? failure.message : "Could not read the published plan.");
      setReading("failed");
    }
  }, [packageId]);
  const started = useRef(false);
  useEffect(() => {
    if (!entered.empty || started.current) return;   // nothing saved yet: start from the published plan
    started.current = true;
    void readPlan(false);
  }, [entered.empty, readPlan]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const contracts = ppsd.data?.contracts ?? [];
  const saved = links.data?.links[rowId]?.ppsdContractId;
  const suggestion = closestContract(row.title, contracts)?.id;
  const chosen = link ?? saved ?? "";

  async function run() {
    setBusy(true); setError(""); setMessage("");
    try {
      if ((link ?? saved ?? "") !== (saved ?? "")) await journeyRequest("PUT", "packages/plan-links", { id: packageId, body: { planRowId: rowId, ppsdContractId: link || null } });
      const planRow = planFormToRow(rowId, row);
      const result = await journeyRequest<{ findings: Finding[] }>("POST", "packages/plan-checks", { id: packageId, body: { planRow } });
      setFindings(result.findings);
      await journeyRequest("PUT", "packages/state/3", { id: packageId, body: { status: "in_progress" } });
      setMessage(`${result.findings.length} checks ran.`);
      links.reload(); onChanged();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not run the checks."); } finally { setBusy(false); }
  }
  const set = (patch: Partial<typeof row>) => setRow({ ...row, ...patch });
  return <JourneyPanel title="Clear the Procurement Plan" purpose="Check the plan row against the PPSD it carries out, against its own dates and against how long comparable procurements took."
    loading={entered.loading} notChecked={notChecked} findings={findings} onDecide={decide} footer={<StepDone packageId={packageId} step={3} onChanged={onChanged} />}>
    {!contracts.length && !ppsd.loading && <p className="journey-note">There is no PPSD record yet. Enter it in step 2 so the plan row can be linked to its PPSD contract.</p>}
    <div className="journey-form">
      <div className="journey-note">
        {reading === "reading" ? <p role="status">Reading this package&apos;s row in the Bank&apos;s published plan…</p>
          : reading === "failed" ? <p role="status">The row could not be filled in from the published plan: {readError}. Type it in below.</p>
          : published ? <p>Filled in from the <a href={published.plan.url} target="_blank" rel="noreferrer">published plan dated {published.plan.date}</a>. Check each value before you run the checks.</p>
          : <p>These are the values you last checked for {rowId}.</p>}
        <Button type="button" variant="outline" disabled={reading === "reading"} onClick={() => void readPlan(true)}>{published ? "Put the plan's values back" : "Fill in from the published plan"}</Button>
      </div>
      {published?.cancelled && <p className="journey-note" role="alert"><strong>The published plan shows this package as cancelled</strong> ({published.status}).</p>}
      {published && <details className="journey-plan-words" open>
        <summary>What the plan says{published.status ? ` · status: ${published.status}` : ""}</summary>
        <table className="journey-table"><thead><tr><th>Plan column</th><th>Words in the plan</th></tr></thead>
          <tbody>{published.words.map((w) => <tr key={w.field}><td>{w.column}</td><td>{w.text}</td></tr>)}</tbody></table>
        {published.missing.length > 0 && <><strong>Not filled in</strong><ul>{published.missing.map((m) => <li key={m}>{m}</li>)}</ul></>}
      </details>}
      <div className="journey-fields">
        <label>Title<input value={row.title} onChange={(e) => set({ title: e.target.value })} /></label>
        <label>Method<input value={row.method} onChange={(e) => set({ method: e.target.value })} /></label>
        <label>Review type<select value={row.reviewType} onChange={(e) => set({ reviewType: e.target.value })}><option value="">Not stated</option><option value="prior">Prior</option><option value="post">Post</option></select></label>
        <label>Competition<select value={row.competition} onChange={(e) => set({ competition: e.target.value })}><option value="">Not stated</option><option value="international">International</option><option value="national">National</option><option value="open">Open</option><option value="limited">Limited</option><option value="direct">Direct</option></select></label>
        <label>Estimated cost (US$)<input value={row.estimatedCostUsd} onChange={(e) => set({ estimatedCostUsd: e.target.value })} /></label>
        <label>Plan period from<input type="date" value={row.periodFrom} onChange={(e) => set({ periodFrom: e.target.value })} /></label>
        <label>Plan period to<input type="date" value={row.periodTo} onChange={(e) => set({ periodTo: e.target.value })} /></label>
        <label>Date of the plan<input type="date" value={row.planDate} onChange={(e) => set({ planDate: e.target.value })} /></label>
        <label>This plan is<select value={row.planVersion} onChange={(e) => set({ planVersion: e.target.value })}><option value="">Not stated</option><option value="initial">The initial plan</option><option value="update">An update</option></select></label>
        {dateKeys.map(([key, label]) => <label key={key}>Planned {label.toLowerCase()}<input type="date" value={row.dates[key] ?? ""} onChange={(e) => set({ dates: { ...row.dates, [key]: e.target.value } })} /></label>)}
      </div>
      <label>Words from the plan for this row<textarea rows={2} value={row.sourceText} onChange={(e) => set({ sourceText: e.target.value })} /></label>
      <label>PPSD contract this row carries out
        <select value={chosen} onChange={(e) => setLink(e.target.value)}>
          <option value="">Not linked</option>
          {contracts.map((c) => <option key={c.id} value={c.id}>{c.title}{c.id === suggestion ? " (suggested)" : ""}</option>)}
        </select>
      </label>
      {!chosen && suggestion && <p className="journey-note">Suggested link: {contracts.find((c) => c.id === suggestion)?.title}. Choose it to confirm; PRISM never links by itself.</p>}
      <div className="journey-finding-actions"><Button type="button" disabled={busy || !row.title.trim()} onClick={() => void run()}>Run the plan checks</Button></div>
      <Status error={error} busy={busy}>{message}</Status>
      {(links.data?.unlinkedPpsdContracts.length ?? 0) > 0 && <p className="journey-note">PPSD contracts with no plan row linked yet: {links.data!.unlinkedPpsdContracts.map((c) => c.title).join(", ")}.</p>}
    </div>
  </JourneyPanel>;
}
