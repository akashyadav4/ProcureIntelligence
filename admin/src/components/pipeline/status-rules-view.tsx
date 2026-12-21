"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import type { StatusCounts, StatusRules } from "@/lib/api/types";
import { ProblemNote } from "@/components/ui/empty-state";

const OVERRIDES: Record<string, string> = { closed: "project status Closed", closing_passed: "closing date passed",
  completion_report: "completion report published" };

const Default = ({ children }: { children: string }) => <span className="w-40 text-xs text-ink-muted">{children}</span>;

/** The parameters that stamp every package active, finished, replaced or stale (procintel.monitoring.status), with a
 * dry run of how many packages a change moves before it is saved. */
export function StatusRulesView() {
  const [data, setData] = useState<{ rules: StatusRules; defaults: StatusRules; customised: boolean; counts: StatusCounts } | null>(null);
  const [draft, setDraft] = useState<StatusRules | null>(null);
  const [dry, setDry] = useState<{ moves: { from: string; to: string; packages: number }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.statusRules().then((d) => (setData(d), setDraft(d.rules))).catch((e) => setError((e as Error).message));
  }, []);
  if (error) return <ProblemNote message={error} />;
  if (!data || !draft) return <p className="text-sm text-ink-muted">Loading…</p>;
  const c = data.counts;
  const run = (f: () => Promise<unknown>) => f().catch((e) => setError((e as Error).message));
  const save = (r: StatusRules) => run(async () => { const d = await api.saveStatusRules(r); setData(d); setDraft(d.rules); setDry(null); });
  const field = "min-h-10 w-28 rounded-md border border-field-line/60 bg-surface px-3 text-right text-sm tabular-nums";
  const changed = JSON.stringify(draft) !== JSON.stringify(data.rules);
  const tiles: [string, number, string, string][] = [
    ["Active", c.status.active, `${c.phase.bidding ?? 0} in bidding · ${c.phase.contract ?? 0} contract running`, "text-brand-strong"],
    ["Finished", c.status.finished, "packages", "text-risk-low"],
    ["Replaced", c.status.replaced, "packages", "text-foreground"],
    ["Stale", c.status.stale, "packages", "text-risk-high"],
  ];
  const row = "flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4";
  const help = "mt-0.5 max-w-xl text-xs text-ink-muted";
  return (
    <div className="space-y-5 text-sm">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([k, n, sub, tone]) => (
          <div key={k} className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{k}</p>
            <p className={`mt-1 text-3xl font-semibold tabular-nums ${tone}`}>{n.toLocaleString()}</p>
            <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-ink-muted">{data.customised ? "Edited rules in use." : "Default rules in use."} Order checked: replaced, contract ended, project ended, contract running, too old, then in bidding.</p>

      <div className="divide-y divide-line rounded-xl border border-line bg-surface">
        <label className={row}>
          <span><span className="block font-semibold">Stale after (share of comparable tenders)</span>
            <span className={help}>No award, and open longer than this share of comparable awarded tenders took.</span></span>
          <span className="flex items-center gap-4">
            <input type="number" step={0.01} min={0.5} max={0.99} className={field} value={draft.stale_quantile}
              onChange={(e) => setDraft({ ...draft, stale_quantile: Number(e.target.value) })} />
            <Default>{`Default ${data.defaults.stale_quantile} · 0.5–0.99`}</Default></span>
        </label>
        <label className={row}>
          <span><span className="block font-semibold">Or after (days)</span>
            <span className={help}>A fixed cap. Leave blank for no cap.</span></span>
          <span className="flex items-center gap-4">
            <input type="number" min={30} className={field} value={draft.stale_max_days ?? ""} placeholder="None"
              onChange={(e) => setDraft({ ...draft, stale_max_days: e.target.value ? Number(e.target.value) : null })} />
            <Default>{`Default ${data.defaults.stale_max_days ?? "none"} · min 30`}</Default></span>
        </label>
        <label className={row}>
          <span><span className="block font-semibold">Contract end margin (days)</span>
            <span className={help}>Extra days after a contract&apos;s expected end before it counts as ended.</span></span>
          <span className="flex items-center gap-4">
            <input type="number" min={0} className={field} value={draft.contract_end_margin}
              onChange={(e) => setDraft({ ...draft, contract_end_margin: Number(e.target.value) })} />
            <Default>{`Default ${data.defaults.contract_end_margin} · min 0`}</Default></span>
        </label>
        <div className={row}>
          <span><span className="block font-semibold" id="est-label">Estimate a contract&apos;s end</span>
            <span className={help}>From comparable contracts, when its duration is not stated.</span></span>
          <span className="flex items-center gap-4">
            <button type="button" role="switch" aria-checked={draft.estimate_contract_end} aria-labelledby="est-label"
              onClick={() => setDraft({ ...draft, estimate_contract_end: !draft.estimate_contract_end })}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${draft.estimate_contract_end ? "bg-brand" : "bg-field-line/50"}`}>
              <span className={`size-5 rounded-full bg-white shadow transition-transform ${draft.estimate_contract_end ? "translate-x-[1.375rem]" : "translate-x-0.5"}`} />
            </button>
            <Default>{`Default ${data.defaults.estimate_contract_end ? "on" : "off"}`}</Default></span>
        </div>
        <div className={row}>
          <span><span className="block font-semibold">A project counts as ended when</span>
            <span className={help}>Any selected condition ends the project.</span></span>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(OVERRIDES).map(([k, label]) => (
              <label key={k} className="inline-flex min-h-8 cursor-pointer items-center rounded-full border border-line bg-surface px-3 text-xs transition-colors hover:bg-subtle has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:checked]:font-semibold has-[:checked]:text-brand-strong has-[:checked]:before:mr-1 has-[:checked]:before:content-['✓'] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand">
                <input type="checkbox" className="sr-only" checked={draft.project_overrides.includes(k)} onChange={(e) => setDraft({ ...draft,
                  project_overrides: e.target.checked ? [...draft.project_overrides, k] : draft.project_overrides.filter((x) => x !== k) })} />
                {label}
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button className="min-h-10 rounded-md border border-brand px-4 font-semibold text-brand hover:bg-brand-soft" onClick={() => run(async () => setDry(await api.statusDryRun(draft)))}>Dry run</button>
        <button disabled={!changed} className="min-h-10 rounded-md bg-brand px-4 font-semibold text-white disabled:bg-field-line/40 disabled:text-ink-muted" onClick={() => save(draft)}>Save changes</button>
        {changed && <button className="text-xs font-semibold text-brand hover:underline" onClick={() => (setDraft(data.rules), setDry(null))}>Discard edits</button>}
        {data.customised && <button className="text-xs font-semibold text-brand hover:underline" onClick={() => save(data.defaults)}>Reset to defaults</button>}
      </div>
      {dry && (
        <p role="status" className="rounded-lg bg-subtle p-3 text-xs">
          <span className="font-semibold">Dry run: </span>
          {dry.moves.length === 0 ? "no package would change status." :
            dry.moves.map((m) => `${m.packages} from ${m.from} to ${m.to}`).join(" · ")}
        </p>
      )}
    </div>
  );
}
