"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import { jobLabel } from "@/components/job-status";
import type { EventBatch, EventJob, ReadFailure } from "@/lib/api/types";
import { when } from "./when";

const STATUS_CLASS: Record<string, string> = { done: "text-risk-low", failed: "text-risk-high", running: "text-brand" };
/** What the page says when a filter has nothing to show. */
const NONE: Record<string, string> = { errors: "errors", jobs: "jobs", "failed-jobs": "failed jobs", refresh: "full refreshes" };

/** Detection batches newest first: what changed, the rules that fired, the job they queued and what it ran. Background jobs
 * sit in the same timeline (running ones, ones with an error, full refreshes), and the page re-reads every 5 seconds while
 * one runs. Filter by data type or event type, or show only jobs; older batches load on request. */
export function EventLogView() {
  const [type, setType] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [batches, setBatches] = useState<EventBatch[] | null>(null);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState<ReadFailure[]>([]);
  const [jobs, setJobs] = useState<EventJob[]>([]);
  const [error, setError] = useState<string | null>(null);

  // poll: the automatic re-read, which does not count as someone using the app
  const load = useCallback((filter: string, before?: string, poll = false) => api.events(filter || undefined, before, poll).then((r) => {
    setTypes((t) => (t.length ? t : r.types));
    setBatches((b) => (before && b ? [...b, ...r.batches] : r.batches));
    setMore(r.more);
    if (!before) {
      setFailed(r.failedReads);
      setJobs(r.jobs ?? []);
    }
  }).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    load("");
  }, [load]);
  // while a job runs, the first page is read again every 5 seconds so that its step and notes stay current
  const running = jobs.some((j) => j.status === "running");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void load(type, undefined, true), 5000);
    return () => clearInterval(t);
  }, [running, type, load]);
  const choose = (t: string) => {
    setType(t);
    setBatches(null);
    load(t);
  };

  // failed reads and jobs sit in the timeline between the batches by time; while older batches are still unloaded, only those
  // newer than the oldest loaded batch are shown, so none appears out of its place
  const oldest = more && batches?.length ? batches[batches.length - 1].at : "";
  const timeline = [...(batches ?? []), ...jobs.filter((j) => j.at >= oldest), ...failed.filter((f) => f.at >= oldest)]
    .sort((x, y) => (y.at < x.at ? -1 : y.at > x.at ? 1 : 0));
  const entityTypes = [...new Set(types.map((t) => t.split(".")[0]))];
  if (error) return <p className="text-sm text-risk-high">{error}</p>;
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 text-sm">
        <span className="text-ink-muted">Show</span>
        <select className="rounded-md border border-line bg-surface px-2 py-1" value={type} onChange={(e) => choose(e.target.value)}>
          <option value="">all events and jobs</option>
          <option value="jobs">jobs only</option>
          <option value="failed-jobs">failed jobs only</option>
          <option value="refresh">full refreshes only</option>
          <option value="errors">errors only (failed reads and jobs)</option>
          {entityTypes.map((t) => (
            <optgroup key={t} label={t}>
              <option value={t}>all {t}</option>
              {types.filter((x) => x.startsWith(`${t}.`)).map((x) => <option key={x} value={x}>{x}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      {batches === null ? <p className="text-sm text-ink-muted">Loading…</p> : timeline.length === 0 ? (
        <p className="text-sm text-ink-muted">No {NONE[type] ?? `events${type ? ` of type ${type}` : ""}`} yet.</p>
      ) : (
        <ol className="space-y-3">
          {timeline.map((t) => "batch" in t
            ? <Batch key={t.batch} b={t} />
            : "job" in t
              ? <JobEntry key={t.job} j={t} />
              : <ReadError key={`${t.entity}:${t.at}`} f={t} />)}
        </ol>
      )}
      {more && batches && (
        <button className="rounded-md border border-line px-3 py-1.5 text-sm" onClick={() => load(type, batches[batches.length - 1].at)}>Older batches</button>
      )}
    </div>
  );
}

function JobEntry({ j }: { j: EventJob }) {
  const now = j.progress?.current;
  const steps = j.progress?.steps ?? [];
  return (
    <li className={`rounded-xl border bg-surface p-4 text-sm ${j.error ? "border-risk-high/50" : "border-line"}`}>
      <header className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-semibold">{when(j.at)}</span>
        <span className={`text-xs ${STATUS_CLASS[j.status] ?? "text-ink-muted"}`}>{j.status}</span>
        <span className="font-medium">{jobLabel(j.kind)}</span>
        <span className="font-mono text-xs text-ink-muted">{j.job}</span>
        {j.attempts ? <span className="text-xs text-ink-muted">attempt{j.attempts === 1 ? "" : "s"}: {j.attempts}</span> : null}
      </header>
      {j.reason && <p className="mt-1 text-xs text-ink-muted">{j.reason}</p>}
      {now && (
        <p className="mt-1 text-xs">
          <span className="text-ink-muted">{j.status === "running" ? "Now:" : "Stopped in:"}</span> {now.name}
          {j.progress?.note && <span className="text-ink-muted"> ({j.progress.note})</span>}
        </p>
      )}
      {j.error && <p className="mt-1 break-all text-xs text-risk-high">{j.error}</p>}
      {steps.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer text-xs text-ink-muted">Steps done ({steps.length})</summary>
          <ul className="mt-1 text-xs">
            {steps.map((s, i) => <li key={`${s.name}:${i}`}>{s.name} <span className="text-ink-muted">{s.seconds} s</span></li>)}
          </ul>
        </details>
      )}
    </li>
  );
}

function ReadError({ f }: { f: ReadFailure }) {
  return (
    <li className="rounded-xl border border-risk-high/50 bg-surface p-4 text-sm">
      <header className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-semibold">{when(f.at)}</span>
        <span className="text-xs text-risk-high">read failed</span>
        <span className="font-mono text-xs text-ink-muted">{f.entity}</span>
      </header>
      <p className="mt-1 break-all text-xs text-risk-high">{f.message}</p>
    </li>
  );
}

function Batch({ b }: { b: EventBatch }) {
  const total = Object.values(b.counts).reduce((a, n) => a + n, 0);
  return (
    <li className="rounded-xl border border-line bg-surface p-4 text-sm">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-3">
        <span className="font-semibold">{when(b.at)}</span>
        <span className="font-mono text-xs text-ink-muted">{b.batch}</span>
        <span className="text-xs text-ink-muted">{Object.entries(b.counts).map(([t, n]) => `${n} ${t}`).join(" · ")}</span>
      </header>
      {b.firings.length > 0 ? (
        <ul className="mb-2 space-y-1 text-xs">
          {b.firings.map((f) => (
            <li key={f.rule}>
              Rule <span className="font-medium">{f.rule}</span> ({f.events} event{f.events === 1 ? "" : "s"}) → {f.actions.join(", ")}
              {f.job && (
                <span> · job <span className="font-mono">{f.job}</span>{" "}
                  {f.jobStatus ? <span className={STATUS_CLASS[f.jobStatus.status] ?? "text-ink-muted"}>{f.jobStatus.status}</span> : <span className="text-ink-muted">(no longer kept)</span>}
                  {f.jobStatus?.error && <span className="text-ink-muted">: {f.jobStatus.error}</span>}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="mb-2 text-xs text-ink-muted">No rule fired (a reconciliation after a full refresh, or only derived events).</p>}
      {b.actionsRun.length > 0 && (
        <p className="mb-2 text-xs"><span className="text-ink-muted">Ran:</span> {b.actionsRun.map((a) => `${a.action}${a.outcome === "ran" ? "" : ` (${a.outcome})`}`).join(" → ")}</p>
      )}
      <details>
        <summary className="cursor-pointer text-xs text-ink-muted">Events ({b.events.length < total ? `${b.events.length} of ${total}` : b.events.length})</summary>
        <ul className="mt-1 max-h-64 overflow-auto text-xs">
          {b.events.map((e, i) => (
            <li key={`${e.type}:${e.key}:${i}`}>
              <span className="font-mono">{e.type}</span> {e.key !== "all" && e.key}
              {e.changed.length > 0 && <span className="text-ink-muted"> ({e.changed.join(", ")})</span>}
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}
