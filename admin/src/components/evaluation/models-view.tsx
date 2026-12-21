"use client";

import { useState } from "react";
import type { EvaluationResponse } from "@/lib/api/types";

const NAMES: Record<string, [string, (v: number) => string, "lower" | "higher"]> = {
  days_p50_mae: ["Typical time: error (days)", (v) => v.toFixed(0), "lower"],
  days_p90_pinball: ["Slow case: pinball loss", (v) => v.toFixed(1), "lower"],
  days_p90_coverage: ["Slow case: share below it", (v) => `${Math.round(v * 100)}%`, "higher"],
  over_180_brier: ["Over 180 days: Brier score", (v) => v.toFixed(3), "lower"],
  over_180_auc: ["Over 180 days: AUC", (v) => v.toFixed(2), "higher"],
};
const USES: Record<string, string> = { days_p50: "typical time", days_p90: "slow case", over_180: "over 180 days" };

/** The timeline model at each retrain: cross-validated error against the baseline (the median of comparable
 * packages), where the model is used, and the latest drift checks. */
export function ModelsView({ data }: { data: EvaluationResponse["models"] }) {
  const [all, setAll] = useState(false);
  const latest = data.retrains.at(-1);
  const history = [...data.retrains].reverse();
  const shown = all ? history : history.slice(0, 8);
  const using = latest?.use ? Object.entries(latest.use).filter(([, u]) => u).map(([k]) => USES[k] ?? k) : [];
  return (
    <div className="-m-5 space-y-6 pb-2">
      <div className="mx-5 mt-5 flex flex-wrap items-center gap-3 rounded-lg bg-subtle px-4 py-3 text-sm">
        {latest ? (<>
          <span className="rounded-full bg-risk-low/10 px-2.5 py-0.5 text-[11px] font-semibold text-risk-low">Trained</span>
          <span>{new Date(latest.trained_at).toLocaleString()}</span>
          <span className="text-ink-muted">{latest.n ?? "–"} packages{latest.projects ? ` · ${latest.projects} projects` : ""}</span>
          <span className="ml-auto text-ink-muted">{using.length ? `Used for ${using.join(", ")}` : "Forecasts use the median of comparable packages"}</span>
        </>) : (<>
          <span className="rounded-full bg-risk-medium/10 px-2.5 py-0.5 text-[11px] font-semibold text-risk-medium">Not trained</span>
          <span>No model has been trained. Forecasts use the median of comparable packages.</span>
        </>)}
      </div>
      {data.retrains.length > 0 && (
        <div>
          <h3 className="px-5 pb-2 text-sm font-semibold">Training history</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-y border-line bg-subtle text-xs font-semibold text-ink-muted">
                <tr><th className="px-5 py-2.5">Trained</th><th className="px-3 py-2.5">Packages</th>
                  {Object.values(NAMES).map(([n]) => <th key={n} className="px-3 py-2.5">{n}</th>)}
                  <th className="px-5 py-2.5">Used for</th></tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.trained_at} className="border-b border-line align-top">
                    <td className="whitespace-nowrap px-5 py-3">{new Date(r.trained_at).toLocaleString()}{r.source && <div className="text-xs text-ink-muted">from {r.source}</div>}</td>
                    <td className="px-3 py-3 tabular-nums">{r.n ?? "–"}{r.projects ? <span className="block text-xs text-ink-muted">{r.projects} projects</span> : null}</td>
                    {Object.entries(NAMES).map(([k, [, fmt, better]]) => {
                      const v = r.metrics[k];
                      if (!v) return <td key={k} className="px-3 py-3">–</td>;
                      const wins = better === "lower" ? v[0] < v[1] : v[0] > v[1];
                      return (
                        <td key={k} className="px-3 py-3 tabular-nums">
                          <span className="font-semibold">{fmt(v[0])}</span> <span className="text-ink-muted">vs {fmt(v[1])}</span>
                          <span className={`mt-1 block w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold ${wins ? "bg-risk-low/10 text-risk-low" : "bg-risk-high/10 text-risk-high"}`}>{wins ? "Better" : "Worse"}</span>
                        </td>
                      );
                    })}
                    <td className="px-5 py-3 text-xs">{r.use ? Object.entries(r.use).filter(([, u]) => u).map(([k]) => USES[k] ?? k).join(", ") || "Baseline everywhere" : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 pt-2 text-xs text-ink-muted">Each metric shows the model, then the baseline (the median of comparable packages).
            {history.length > 8 && <button type="button" className="font-semibold text-brand hover:underline" onClick={() => setAll(!all)}>{all ? "Show the latest 8" : `Show all ${history.length}`}</button>}</p>
        </div>
      )}
      <div>
        <h3 className="px-5 pb-1 text-sm font-semibold">Drift checks</h3>
        <p className="px-5 pb-2 text-xs text-ink-muted">Packages awarded after training, tested out of sample.</p>
        {data.driftChecks.length === 0 ? <p className="px-5 pb-3 text-sm text-ink-muted">No drift checks recorded.</p> : (
          <table className="w-full text-left text-[13px]">
            <thead className="border-y border-line bg-subtle text-xs font-semibold text-ink-muted"><tr><th className="px-5 py-2.5">Checked</th><th className="px-3 py-2.5">Result</th><th className="px-5 py-2.5">Action</th></tr></thead>
            <tbody>
              {data.driftChecks.map((d) => (
                <tr key={d.at} className="border-b border-line last:border-0">
                  <td className="whitespace-nowrap px-5 py-3">{new Date(d.at).toLocaleString()}</td>
                  <td className="px-3 py-3 text-ink-muted">{d.why}</td>
                  <td className="px-5 py-3">{d.retrain ? <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-strong">Retrain queued</span> : <span className="text-xs text-ink-muted">None</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
