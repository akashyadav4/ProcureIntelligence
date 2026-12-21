"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import type { PipelineResponse } from "@/lib/api/types";
import { RulesEditor } from "./rules-editor";
import { ProblemNote } from "@/components/ui/empty-state";

/** The rules: which events lead to which actions, with the editor (validation, dry run on the last days' events,
 * reset to the defaults). */
export function RulesView() {
  const [data, setData] = useState<PipelineResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.pipeline().then(setData).catch((e) => setError((e as Error).message));
  }, []);
  if (error) return <ProblemNote message={error} />;
  if (!data) return <p className="text-sm text-ink-muted">Loading…</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">{data.rules.length} rules</span>
        <span className="rounded-full bg-subtle px-2.5 py-0.5 text-xs font-semibold text-ink-muted">{data.customised ? "Edited" : "Defaults"}</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="hidden grid-cols-[minmax(11rem,1fr)_minmax(0,2fr)_minmax(0,2fr)] gap-6 border-b border-line bg-subtle px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-ink-muted lg:grid">
          <span>Rule</span><span>When these events arrive</span><span>Run these actions</span>
        </div>
        <ul className="divide-y divide-line">
          {data.rules.map((r) => (
            <li key={r.id} className={`grid gap-3 px-5 py-4 lg:grid-cols-[minmax(11rem,1fr)_minmax(0,2fr)_minmax(0,2fr)] lg:gap-6 ${r.enabled ? "" : "opacity-60"}`}>
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold">{r.id}</p>
                <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.enabled ? "bg-risk-low/10 text-risk-low" : "bg-subtle text-ink-muted"}`}>{r.enabled ? "Enabled" : "Disabled"}</span>
              </div>
              <div className="min-w-0">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted lg:hidden">When</p>
                <div className="flex flex-wrap gap-1.5">
                  {r.on.map((e) => <span key={e} className="rounded-md border border-line bg-subtle px-2 py-0.5 font-mono text-xs">{e}</span>)}
                </div>
                {r.fields.length > 0 && <p className="mt-1.5 text-xs text-ink-muted">Only when these change: {r.fields.join(", ")}</p>}
              </div>
              <div className="min-w-0">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted lg:hidden">Then</p>
                <div className="flex flex-wrap gap-1.5">
                  {r.do.map((d) => <span key={d} className="rounded-md bg-brand-soft px-2 py-0.5 font-mono text-xs text-brand-strong">{d}</span>)}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="rounded-xl border border-line bg-surface p-4">
        <h2 className="mb-2 text-sm font-semibold">Edit</h2>
        <RulesEditor data={data} onSaved={setData} />
      </div>
    </div>
  );
}
