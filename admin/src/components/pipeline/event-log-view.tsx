"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Download, RefreshCw, Search, X } from "lucide-react";
import { api } from "@/lib/api/client";
import { jobLabel } from "@/components/job-status";
import type { EventBatch, EventJob, ReadFailure } from "@/lib/api/types";
import { when } from "./when";
import { ProblemNote } from "@/components/ui/empty-state";

type Result = "done" | "failed" | "running" | "none" | "error";
type Row =
  | { kind: "batch"; at: string; id: string; b: EventBatch; result: Result; hay: string }
  | { kind: "error"; at: string; id: string; f: ReadFailure; result: "error"; hay: string }
  | { kind: "job"; at: string; id: string; j: EventJob; result: Result; hay: string };

const RESULTS: [Result | "all", string][] = [["all", "All"], ["done", "Done"], ["failed", "Failed"], ["running", "Running"], ["none", "No action"], ["error", "Read errors"]];
const RANGES: [string, string, number][] = [["1h", "Last hour", 3600e3], ["24h", "Last 24 hours", 86400e3], ["7d", "Last 7 days", 7 * 86400e3], ["all", "All loaded", 0]];
const BADGE: Record<Result, string> = {
  done: "bg-risk-low/10 text-risk-low", failed: "bg-risk-high/10 text-risk-high", error: "bg-risk-high/10 text-risk-high",
  running: "bg-brand-soft text-brand-strong", none: "bg-subtle text-ink-muted",
};
const RESULT_LABEL: Record<Result, string> = { done: "Done", failed: "Failed", running: "Running", none: "No action", error: "Read error" };
const chipFor = (type: string) => type.endsWith(".added") ? "bg-risk-low/10 text-risk-low"
  : type.endsWith(".removed") ? "bg-risk-high/10 text-risk-high" : "bg-subtle text-ink-muted";

const jobResult = (j: EventJob): Result => (j.status === "failed" || j.error ? "failed" : j.status === "done" ? "done" : j.status === "running" || j.status === "pending" ? "running" : "none");

function resultOf(b: EventBatch): Result {
  const st = b.firings.map((f) => f.jobStatus?.status);
  if (st.includes("failed")) return "failed";
  if (st.includes("running")) return "running";
  return b.firings.length ? "done" : "none";
}

/** The event log as a log viewer: one row per detection batch (or failed source read), filters for event type, result,
 * time range and free text, 25 rows a page, a detail row on click, and a CSV of what the filters show. The server
 * filters by event type and hands over 100 batches at a time; the other filters work on what is loaded. */
export function EventLogView() {
  const [type, setType] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [batches, setBatches] = useState<EventBatch[] | null>(null);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState<ReadFailure[]>([]);
  const [jobs, setJobs] = useState<EventJob[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [q, setQ] = useState("");
  const [result, setResult] = useState<Result | "all">("all");
  const [range, setRange] = useState("all");
  const [size, setSize] = useState(25);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now()); // refreshed with the data, so the time filter stays pure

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
  useEffect(() => { load(""); }, [load]);
  // while a job runs, the first page is read again every 5 seconds so that its step and notes stay current
  const running = jobs.some((j) => j.status === "running");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void load(type, undefined, true), 5000);
    return () => clearInterval(t);
  }, [running, type, load]);

  const choose = (t: string) => { setNow(Date.now()); setType(t); setBatches(null); setPage(0); setOpen(null); load(t); };
  const refresh = () => { setBatches(null); setNow(Date.now()); load(type); };
  const loadOlder = async () => {
    if (!batches?.length) return;
    setLoadingMore(true);
    await load(type, batches[batches.length - 1].at);
    setLoadingMore(false);
  };

  // failed reads sit in the list by time; while older batches are still unloaded, only the failures newer than the
  // oldest loaded batch are listed, so none appears out of its place
  const rows = useMemo<Row[]>(() => {
    const oldest = more && batches?.length ? batches[batches.length - 1].at : "";
    const out: Row[] = (batches ?? []).map((b) => ({
      kind: "batch", at: b.at, id: b.batch, b, result: resultOf(b),
      hay: [b.batch, ...Object.keys(b.counts), ...b.firings.flatMap((f) => [f.rule, ...f.actions, f.job ?? ""]), ...b.actionsRun.map((a) => a.action),
        ...b.events.flatMap((e) => [e.type, e.key])].join(" ").toLowerCase(),
    }));
    for (const j of jobs.filter((x) => x.at >= oldest)) out.push({ kind: "job", at: j.at, id: `job:${j.job}`, j, result: jobResult(j), hay: `${j.job} ${j.kind} ${jobLabel(j.kind)} ${j.status} ${j.reason ?? ""} ${j.error ?? ""}`.toLowerCase() });
    for (const f of failed.filter((x) => x.at >= oldest)) out.push({ kind: "error", at: f.at, id: `${f.entity}:${f.at}`, f, result: "error", hay: `${f.entity} ${f.message}`.toLowerCase() });
    return out.sort((x, y) => (y.at < x.at ? -1 : y.at > x.at ? 1 : 0));
  }, [batches, failed, jobs, more]);

  const shown = useMemo(() => {
    const span = RANGES.find((r) => r[0] === range)?.[2] ?? 0;
    const cutoff = span ? now - span : 0;
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => (result === "all" || r.result === result) && (!cutoff || Date.parse(r.at) >= cutoff) && (!needle || r.hay.includes(needle)));
  }, [rows, result, range, q, now]);

  const pages = Math.max(1, Math.ceil(shown.length / size));
  const at = Math.min(page, pages - 1);
  const slice = shown.slice(at * size, at * size + size);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length };
    for (const r of rows) c[r.result] = (c[r.result] ?? 0) + 1;
    return c;
  }, [rows]);
  const filtered = q.trim() !== "" || result !== "all" || range !== "all";
  const clear = () => { setQ(""); setResult("all"); setRange("all"); setPage(0); };
  const entityTypes = [...new Set(types.map((t) => t.split(".")[0]))];

  function exportCsv() {
    // a cell that starts with = + - or @ would be read as a formula by a spreadsheet, so it is prefixed with a quote
    const esc = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
    const lines = [["time", "batch", "result", "events", "rules", "actions"].join(",")];
    for (const r of shown) {
      lines.push(r.kind === "batch"
        ? [r.at, r.id, r.result, Object.entries(r.b.counts).map(([t, n]) => `${n} ${t}`).join("; "), r.b.firings.map((f) => f.rule).join("; "), r.b.actionsRun.map((a) => a.action).join("; ")].map(esc).join(",")
        : r.kind === "job"
          ? [r.at, r.j.job, r.result, jobLabel(r.j.kind), "", ""].map(esc).join(",")
          : [r.at, r.f.entity, "read error", r.f.message, "", ""].map(esc).join(","));
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    a.download = "event-log.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  if (error) return <ProblemNote message={error} />;
  const control = "min-h-10 rounded-md border border-field-line/60 bg-surface px-3 text-sm";
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className={`${control} flex min-w-60 flex-1 items-center gap-2 focus-within:border-brand`}>
            <Search size={16} className="shrink-0 text-ink-muted" aria-hidden />
            <span className="sr-only">Search the log</span>
            <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search batch, rule, action or id"
              className="w-full bg-transparent outline-none" />
            {q && <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="text-ink-muted hover:text-foreground"><X size={14} /></button>}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <span className="font-semibold">Event</span>
            <select className={control} value={type} onChange={(e) => choose(e.target.value)}>
              <option value="">All events and jobs</option>
              <option value="jobs">Jobs only</option>
              <option value="failed-jobs">Failed jobs only</option>
              <option value="refresh">Full refreshes only</option>
              <option value="errors">Errors only (failed reads and jobs)</option>
              {entityTypes.map((t) => (
                <optgroup key={t} label={t}>
                  <option value={t}>All {t}</option>
                  {types.filter((x) => x.startsWith(`${t}.`)).map((x) => <option key={x} value={x}>{x}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <span className="font-semibold">Time</span>
            <select className={control} value={range} onChange={(e) => { setRange(e.target.value); setPage(0); }}>
              {RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <button type="button" onClick={refresh} className={`${control} inline-flex items-center gap-2 font-semibold hover:bg-subtle`}><RefreshCw size={14} aria-hidden /> Refresh</button>
          <button type="button" onClick={exportCsv} disabled={!shown.length} className={`${control} inline-flex items-center gap-2 font-semibold hover:bg-subtle disabled:opacity-50`}><Download size={14} aria-hidden /> Export CSV</button>
        </div>
        <div role="group" aria-label="Result" className="flex flex-wrap items-center gap-1.5">
          {RESULTS.map(([v, l]) => (
            <button key={v} type="button" aria-pressed={result === v} onClick={() => { setResult(v); setPage(0); }}
              className={`min-h-8 rounded-full border px-3 text-xs font-semibold ${result === v ? "border-brand bg-brand-soft text-brand-strong" : "border-line text-ink-muted hover:bg-subtle"}`}>
              {l} <span className="tabular-nums opacity-70">{counts[v] ?? 0}</span>
            </button>
          ))}
          {filtered && <button type="button" onClick={clear} className="ml-1 text-xs font-semibold text-brand hover:underline">Clear filters</button>}
        </div>
      </div>

      {batches === null ? <p className="text-sm text-ink-muted">Loading…</p> : (
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="w-10 py-2.5 pl-4"><span className="sr-only">Details</span></th>
                <th className="py-2.5 pr-4">Time</th>
                <th className="py-2.5 pr-4">Events</th>
                <th className="hidden py-2.5 pr-4 md:table-cell">Rules</th>
                <th className="py-2.5 pr-4">Result</th>
                <th className="hidden py-2.5 pr-4 text-right lg:table-cell">Batch</th>
              </tr>
            </thead>
            <tbody>
              {slice.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-ink-muted">
                  {rows.length === 0 ? "No events recorded. Events appear once a source has been read." : "No entries match these filters."}
                  {filtered && <> <button type="button" onClick={clear} className="font-semibold text-brand hover:underline">Clear filters</button></>}
                </td></tr>
              )}
              {slice.map((r) => {
                const isOpen = open === r.id;
                return (
                  <Fragment key={r.id}>
                    <tr className={`border-b border-line align-top ${isOpen ? "bg-subtle/60" : "hover:bg-subtle/40"}`}>
                      <td className="py-3 pl-4">
                        <button type="button" aria-expanded={isOpen} aria-label={isOpen ? "Hide details" : "Show details"} onClick={() => setOpen(isOpen ? null : r.id)}
                          className="grid size-6 place-items-center rounded text-ink-muted hover:bg-subtle"><ChevronDown size={16} className={isOpen ? "" : "-rotate-90"} aria-hidden /></button>
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs">{when(r.at)}</td>
                      <td className="py-3 pr-4">
                        {r.kind === "batch"
                          ? <div className="flex flex-wrap gap-1.5">{Object.entries(r.b.counts).map(([t, n]) => <span key={t} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${chipFor(t)}`}>{n} {t}</span>)}</div>
                          : r.kind === "job"
                            ? <span className="font-medium">{jobLabel(r.j.kind)}</span>
                            : <span className="font-mono text-xs">{r.f.entity}</span>}
                      </td>
                      <td className="hidden py-3 pr-4 text-xs md:table-cell">
                        {r.kind === "batch" ? (r.b.firings.length ? r.b.firings.map((f) => f.rule).join(", ") : <span className="text-ink-muted">None fired</span>) : <span className="text-ink-muted">{r.kind === "job" ? "Background job" : "Source read"}</span>}
                      </td>
                      <td className="py-3 pr-4"><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${BADGE[r.result]}`}>{RESULT_LABEL[r.result]}</span></td>
                      <td className="hidden max-w-52 truncate py-3 pr-4 text-right font-mono text-[11px] text-ink-muted lg:table-cell" title={r.kind === "batch" ? r.id : undefined}>{r.kind === "batch" ? r.id : r.kind === "job" ? r.j.job : ""}</td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-line bg-subtle/60"><td /><td colSpan={5} className="pb-4 pr-4 pt-1">
                        {r.kind === "error" ? <p className="break-all text-xs text-risk-high">{r.f.message}</p> : r.kind === "job" ? <JobDetail j={r.j} /> : <Detail b={r.b} />}
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-ink-muted">
            <span>
              {shown.length ? `${at * size + 1}–${Math.min(shown.length, at * size + size)} of ${shown.length}` : "0 entries"}{filtered ? " (filtered)" : ""} · {rows.length} loaded
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {more && at === pages - 1 && (
                <button type="button" onClick={loadOlder} disabled={loadingMore} className="min-h-9 rounded-md border border-brand px-3 text-xs font-semibold text-brand hover:bg-brand-soft disabled:opacity-60">
                  {loadingMore ? "Loading…" : "Load older entries"}
                </button>
              )}
              <label className="flex items-center gap-1.5">Rows
                <select className="min-h-9 rounded-md border border-field-line/60 bg-surface px-2 text-xs text-foreground" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0); }}>
                  {[10, 25, 50, 100].map((n) => <option key={n}>{n}</option>)}
                </select>
              </label>
              <div className="flex items-center gap-1">
                <button type="button" aria-label="Previous page" disabled={at === 0} onClick={() => setPage(at - 1)} className="grid size-9 place-items-center rounded-md border border-line hover:bg-subtle disabled:opacity-40"><ChevronLeft size={16} /></button>
                <span className="px-2 tabular-nums text-foreground">Page {at + 1} of {pages}</span>
                <button type="button" aria-label="Next page" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} className="grid size-9 place-items-center rounded-md border border-line hover:bg-subtle disabled:opacity-40"><ChevronRight size={16} /></button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const STATUS_CLASS: Record<string, string> = { done: "text-risk-low", failed: "text-risk-high", running: "text-brand" };

function Detail({ b }: { b: EventBatch }) {
  const total = Object.values(b.counts).reduce((a, n) => a + n, 0);
  return (
    <div className="space-y-3 text-xs">
      {b.firings.length > 0 ? (
        <ul className="space-y-2">
          {b.firings.map((f) => (
            <li key={f.rule} className="rounded-lg border border-line bg-surface p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">{f.rule}</span>
                <span className="text-ink-muted">· {f.events} event{f.events === 1 ? "" : "s"} →</span>
                {f.actions.map((a) => <span key={a} className="rounded-md bg-brand-soft px-2 py-0.5 font-mono text-brand-strong">{a}</span>)}
              </div>
              {f.job && (
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2">
                  <span className="text-ink-muted">Job <span className="font-mono">{f.job}</span></span>
                  {f.jobStatus ? <span className={`font-semibold ${STATUS_CLASS[f.jobStatus.status] ?? "text-ink-muted"}`}>{f.jobStatus.status}</span> : <span className="text-ink-muted">no longer kept</span>}
                  {f.jobStatus?.error && <span className="break-all text-risk-high">{f.jobStatus.error}</span>}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="text-ink-muted">No rule fired for this batch.</p>}
      {b.actionsRun.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5"><span className="text-ink-muted">Ran</span>
          {b.actionsRun.map((a, i) => <span key={i} className="rounded-md border border-line bg-surface px-2 py-0.5 font-mono">{a.action}{a.outcome === "ran" ? "" : ` (${a.outcome})`}</span>)}</p>
      )}
      <div>
        <p className="mb-1 font-semibold text-ink-muted">Events ({b.events.length < total ? `${b.events.length} of ${total}` : b.events.length})</p>
        <ul className="max-h-56 space-y-0.5 overflow-auto rounded-lg border border-line bg-surface p-2 font-mono">
          {b.events.map((e, i) => (
            <li key={`${e.type}:${e.key}:${i}`}>{e.type} {e.key !== "all" && e.key}{e.changed.length > 0 && <span className="text-ink-muted"> ({e.changed.join(", ")})</span>}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function JobDetail({ j }: { j: EventJob }) {
  const now = j.progress?.current;
  const steps = j.progress?.steps ?? [];
  return (
    <div className="space-y-2 text-xs">
      <p className="flex flex-wrap items-center gap-x-3 text-ink-muted">
        <span>Job <span className="font-mono">{j.job}</span></span>
        {j.attempts ? <span>attempt{j.attempts === 1 ? "" : "s"}: {j.attempts}</span> : null}
        {j.finishedAt && <span>finished {when(j.finishedAt)}</span>}
      </p>
      {j.reason && <p>{j.reason}</p>}
      {now && <p><span className="text-ink-muted">{j.status === "running" ? "Now:" : "Stopped in:"}</span> {now.name}{j.progress?.note && <span className="text-ink-muted"> ({j.progress.note})</span>}</p>}
      {j.error && <p className="break-all text-risk-high">{j.error}</p>}
      {steps.length > 0 && (
        <div>
          <p className="mb-1 font-semibold text-ink-muted">Steps done ({steps.length})</p>
          <ul className="max-h-56 space-y-0.5 overflow-auto rounded-lg border border-line bg-surface p-2">
            {steps.map((s, i) => <li key={`${s.name}:${i}`}>{s.name} <span className="text-ink-muted">{s.seconds} s</span></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
