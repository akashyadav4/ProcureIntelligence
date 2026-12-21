"use client";

import { useState } from "react";
import { jobLabel } from "@/components/job-status";
import type { DataOverview } from "@/lib/api/data";
import { StatusBadge, ago } from "./status";

const SYNC_HEALTH: Record<string, string> = { applied: "ok", "dry-run": "ok", running: "running", refused: "warn", failed: "fail" };

const DAY = 86400e3;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const minutes = (from: string, to: string | null) => {
  if (!to) return "running";
  const sec = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 1000);
  return sec < 90 ? `${sec} s` : sec < 5400 ? `${Math.round(sec / 60)} min` : `${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)} min`;
};

/** What ran: three counts, every sync as a row, the last ingestion refresh step by step, and the job queue. Updates live. */
export function ActivityView({ data }: { data: DataOverview }) {
  const [now] = useState(() => Date.now());   // "today" is the last 24 hours, read once so the count does not jump on every refresh
  const queued = data.jobs.filter((j) => j.status === "pending").length;
  const running = data.jobs.filter((j) => j.status === "running").length;
  const failedToday = data.jobs.filter((j) => j.status === "failed" && now - new Date(j.finished_at ?? j.created_at).getTime() < DAY).length;
  const tiles: [string, number, string, string][] = [
    ["Jobs queued", queued, "waiting for a free worker", "text-foreground"],
    ["Running", running, "now", running ? "text-brand-strong" : "text-foreground"],
    ["Failed today", failedToday, "in the last 24 hours", failedToday ? "text-risk-high" : "text-foreground"],
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {tiles.map(([k, n, sub, tone]) => (
          <div key={k} className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{k}</p>
            <p className={`mt-1 text-3xl font-semibold tabular-nums ${tone}`}>{n}</p>
            <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>
          </div>
        ))}
      </div>

      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <header className="border-b border-line px-5 py-4">
          <h2 className="text-base font-semibold">Recent syncs</h2>
          <p className="mt-0.5 text-sm text-ink-muted">Each sync is checked, copied, verified, then swapped in. A failed run changes nothing.</p>
        </header>
        {!data.syncs.length ? <p className="px-5 py-8 text-center text-sm text-ink-muted">No syncs recorded. Start a dry run from Sources.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <tr><th className="px-5 py-2.5">Started</th><th className="py-2.5 pr-4">Sync</th><th className="py-2.5 pr-4">Steps</th><th className="py-2.5 pr-4">Duration</th><th className="py-2.5 pr-5">Result</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.syncs.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs">{when(r.started_at)}</td>
                    <td className="py-3 pr-4">
                      <span className="font-medium">{r.mode === "apply" ? "Sync" : "Dry run"}</span>
                      <span className="block text-xs text-ink-muted">from {r.source} · contract {r.contract}</span>
                    </td>
                    <td className="py-3 pr-4 text-xs text-ink-muted" title={r.steps.map((s) => `${s.step} ${s.seconds}s`).join("\n")}>
                      {r.steps.map((s) => s.step).join(" → ") || "–"}
                      {r.error && <span className="mt-1 block break-all text-risk-high">{r.error}</span>}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-xs">{minutes(r.started_at, r.finished_at)}</td>
                    <td className="py-3 pr-5"><StatusBadge status={SYNC_HEALTH[r.status] ?? "unknown"} label={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-surface p-5">
          <header className="flex items-center gap-2">
            <h2 className="text-base font-semibold">Last ingestion refresh</h2>
            {data.refresh && <StatusBadge className="ml-auto" status={data.refresh.status === "ok" ? "ok" : "fail"} label={data.refresh.status} />}
          </header>
          <p className="mt-0.5 text-sm text-ink-muted">
            {data.refresh ? `Finished ${ago(data.refresh.finishedAt ?? data.refresh.startedAt)}. Reads every source and rebuilds what depends on it.` : "No refresh recorded."}
          </p>
          <div className="mt-4">
            {data.refresh && <StepBars steps={data.refresh.steps} />}
            {data.refresh?.error && <p className="mt-2 break-all text-xs text-risk-high">{data.refresh.error}</p>}
          </div>
        </section>
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="text-base font-semibold">Job queue</h2>
          <p className="mt-0.5 text-sm text-ink-muted">Jobs run one at a time, so a sync never overlaps a refresh.</p>
          <div className="mt-4 max-h-96 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-ink-muted"><tr><th className="py-1.5 pr-3 font-semibold">Job</th><th className="py-1.5 pr-3 font-semibold">Status</th><th className="py-1.5 pr-3 font-semibold">Why</th><th className="py-1.5 font-semibold">When</th></tr></thead>
              <tbody className="divide-y divide-line">
                {data.jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="py-2 pr-3 font-medium">{jobLabel(j.kind)}</td>
                    <td className="py-2 pr-3"><StatusBadge status={j.status === "done" ? "ok" : j.status === "failed" ? "fail" : j.status === "running" ? "running" : "unknown"} label={j.status} /></td>
                    <td className="max-w-[14rem] truncate py-2 pr-3 text-ink-muted" title={j.error ?? j.reason}>{j.error ?? j.reason}</td>
                    <td className="whitespace-nowrap py-2 text-ink-muted">{ago(j.finished_at ?? j.started_at ?? j.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

/** Each step of a run as a bar sized by its time, so the slow steps stand out. */
function StepBars({ steps }: { steps: { step: string; seconds: number }[] }) {
  const max = Math.max(...steps.map((s) => s.seconds), 1);
  return (
    <ul className="space-y-1 text-[11px]">
      {steps.map((s) => (
        <li key={s.step} className="grid grid-cols-[minmax(0,14rem)_1fr_3.5rem] items-center gap-2">
          <span className="truncate" title={s.step}>{s.step}</span>
          <span className="h-2 rounded-sm bg-brand-2" style={{ width: `${Math.max((s.seconds / max) * 100, 1)}%` }} aria-hidden />
          <span className="text-right tabular-nums text-ink-muted">{s.seconds}s</span>
        </li>
      ))}
    </ul>
  );
}
