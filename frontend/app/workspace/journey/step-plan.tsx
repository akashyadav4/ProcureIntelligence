"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { journeyRequest, useJourney } from "./journey-client";
import { closestContract, type Finding, type StepProps } from "./journey-data";
import { useFindings } from "./journey-findings";
import { JourneyPanel } from "./journey-panel";
import { Status, StepDone } from "./step-controls";

type Links = { links: Record<string, { ppsdContractId: string }>; unlinkedPpsdContracts: { id: string; title: string }[] };
type SavedRow = { title?: string; method?: string; reviewType?: string; competition?: string; estimatedCostUsd?: number; plannedDates?: Record<string, string>; periodFrom?: string; periodTo?: string; planDate?: string; sourceText?: string };
type Ppsd = { contracts: { id: string; title: string }[] };
const dateKeys = [["notice", "Notice"], ["bidOpening", "Bid opening"], ["evaluationReport", "Evaluation report"], ["award", "Award"], ["contractSigning", "Contract signing"]] as const;

export function StepPlan({ packageId, projectId, name, method, reviewType, tenderDate, notChecked, onChanged }: StepProps) {
  const rowId = packageId.split("/").slice(1).join("/");
  const ppsd = useJourney<Ppsd>("projects/ppsd", projectId);
  const links = useJourney<Links>("packages/plan-links", packageId);
  const { findings, setFindings, decide } = useFindings("package", packageId, 3, onChanged);
  const [row, setRow] = useState({ title: name ?? "", method: method ?? "", reviewType: reviewType ?? "", competition: "", estimatedCostUsd: "", periodFrom: "", periodTo: "", planDate: "", sourceText: "" });
  const [dates, setDates] = useState<Record<string, string>>({ notice: tenderDate ?? "" });
  const [link, setLink] = useState<string>();
  const entered = useJourney<{ entry: SavedRow }>("packages/entries/3", packageId);
  useEffect(() => {
    const entry = entered.data?.entry;
    if (!entry) return;
    const { plannedDates, estimatedCostUsd, ...rest } = entry;
    /* eslint-disable react-hooks/set-state-in-effect */
    setRow((now) => ({ ...now, ...Object.fromEntries(Object.entries(rest).filter(([key]) => key in now)), estimatedCostUsd: String(estimatedCostUsd ?? "") }));
    if (plannedDates) setDates(plannedDates);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [entered.data]);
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
      const cost = row.estimatedCostUsd.trim() ? Number(row.estimatedCostUsd.replace(/[,_\s]/g, "")) : undefined;
      if (cost !== undefined && !Number.isFinite(cost)) throw new Error("The estimated cost must be a number.");
      const planRow = { id: rowId, title: row.title, method: row.method || undefined, reviewType: row.reviewType || undefined, competition: row.competition || undefined,
        estimatedCostUsd: cost, plannedDates: Object.fromEntries(Object.entries(dates).filter(([, v]) => v)), periodFrom: row.periodFrom || undefined,
        periodTo: row.periodTo || undefined, planDate: row.planDate || undefined, sourceText: row.sourceText };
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
      <p className="journey-note">The plan row below is for this package ({rowId}). Complete it from the Bank&apos;s published plan; the words from the plan help show where each value came from.</p>
      <div className="journey-fields">
        <label>Title<input value={row.title} onChange={(e) => set({ title: e.target.value })} /></label>
        <label>Method<input value={row.method} onChange={(e) => set({ method: e.target.value })} /></label>
        <label>Review type<select value={row.reviewType} onChange={(e) => set({ reviewType: e.target.value })}><option value="">Not stated</option><option value="prior">Prior</option><option value="post">Post</option></select></label>
        <label>Competition<select value={row.competition} onChange={(e) => set({ competition: e.target.value })}><option value="">Not stated</option><option value="international">International</option><option value="national">National</option><option value="open">Open</option><option value="limited">Limited</option><option value="direct">Direct</option></select></label>
        <label>Estimated cost (US$)<input value={row.estimatedCostUsd} onChange={(e) => set({ estimatedCostUsd: e.target.value })} /></label>
        <label>Plan period from<input type="date" value={row.periodFrom} onChange={(e) => set({ periodFrom: e.target.value })} /></label>
        <label>Plan period to<input type="date" value={row.periodTo} onChange={(e) => set({ periodTo: e.target.value })} /></label>
        <label>Date of the plan<input type="date" value={row.planDate} onChange={(e) => set({ planDate: e.target.value })} /></label>
        {dateKeys.map(([key, label]) => <label key={key}>Planned {label.toLowerCase()}<input type="date" value={dates[key] ?? ""} onChange={(e) => setDates({ ...dates, [key]: e.target.value })} /></label>)}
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
