"use client";

import { Fragment, useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { api } from "@/lib/api/client";
import type { Job, JobsResponse } from "@/lib/api/types";
import { jobLabel, jobState, unfinishedFirst } from "@/components/job-status";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** The work the app does in the background, newest first: what it is, why it ran, and how it went. */
export function JobsList() {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [queue, setQueue] = useState<JobsResponse | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const act = (p: Promise<JobsResponse>) => p.then((r) => { setJobs(unfinishedFirst(r.jobs)); setQueue(r); setNote(null); }).catch((e: Error) => setNote(e.message));
  useEffect(() => {
    const load = () => api.jobs().then((r) => { setJobs(unfinishedFirst(r.jobs)); setQueue(r); }).catch(() => setJobs([]));
    void load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, []);
  const live = (jobs ?? []).filter((j) => j.status === "running" || j.status === "pending");
  const finished = (jobs ?? []).filter((j) => j.status === "done" || j.status === "failed");
  // one row per kind of job: how many times it ran, the last run and how it ended (the list is newest first)
  const groups = [...finished.reduce((m, j) => m.set(j.kind, [...(m.get(j.kind) ?? []), j]), new Map<string, Job[]>())].map(([kind, runs]) => ({
    kind, runs, last: runs[0], failures: runs.filter((r) => r.status === "failed").length,
  }));
  return (
    <section className="space-y-5">
      <p className="text-sm text-ink-muted">
        {queue?.waitsForModels ? <>Heavy jobs wait while a user request is using a model, then start {queue.runAfterIdleSeconds} s after it frees. Light jobs never wait.</> : <>Light jobs start at once; heavy jobs wait for {queue?.runAfterIdleSeconds ?? 5} s without requests.</>}{" "}
        Updates every 10 seconds.
      </p>
      {note && <p className="text-sm text-risk-high">{note}</p>}
      {jobs === null ? <p className="text-sm text-ink-muted">Loading…</p> : jobs.length === 0 ? <p className="text-sm text-ink-muted">No jobs recorded.</p> : (<>
        {live.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <h3 className="border-b border-line px-5 py-3 font-semibold">Running and waiting <span className="font-normal text-ink-muted">· {live.length}</span></h3>
            <ul className="divide-y divide-line">
              {live.map((j) => {
                const s = jobState(j, queue);
                return (
                  <li key={j.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3 text-sm">
                    <span className="min-w-0"><span className="block font-medium">{jobLabel(j.kind)}</span><span className="block text-xs text-ink-muted">{j.reason}</span></span>
                    <span className="flex flex-wrap items-center gap-3">
                      <span className="text-xs text-ink-muted">{s.text}</span>
                      {j.hold || (j.not_before && new Date(`${j.not_before}Z`) > new Date())
                        ? <button type="button" className="min-h-9 rounded-md border border-brand px-3 text-xs font-semibold text-brand hover:bg-brand-soft" onClick={() => void act(api.resumeJob(j.id))}>{j.hold ? "Resume" : "Run now"}</button>
                        : <button type="button" className="min-h-9 rounded-md border border-brand px-3 text-xs font-semibold text-brand hover:bg-brand-soft" onClick={() => void act(api.pauseJob(j.id))}>Pause</button>}
                      <select aria-label={`Run ${jobLabel(j.kind)} later`} className="min-h-9 rounded-md border border-field-line/60 bg-surface px-2 text-xs" value=""
                        onChange={(e) => e.target.value && void act(api.laterJob(j.id, e.target.value as "30m"))}>
                        <option value="">Run later…</option>
                        <option value="30m">in 30 minutes</option>
                        <option value="1h">in 1 hour</option>
                        <option value="2h">in 2 hours</option>
                        <option value="4h">in 4 hours</option>
                        <option value="tonight">tonight (22:00)</option>
                      </select>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {groups.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-3">
              <h3 className="font-semibold">Grouped by job</h3>
              <span className="text-xs text-ink-muted">Repeated runs are grouped. Open a job to see every run.</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <tr><th className="w-10 py-2.5 pl-4"><span className="sr-only">Runs</span></th><th className="py-2.5 pr-4">Job</th><th className="hidden py-2.5 pr-4 md:table-cell">Why</th><th className="py-2.5 pr-4">Runs</th><th className="py-2.5 pr-4">Last run</th><th className="py-2.5 pr-5">Result</th></tr>
                </thead>
                <tbody>
                  {groups.map((g) => {
                    const isOpen = open === g.kind;
                    const s = jobState(g.last, queue);
                    return (
                      <Fragment key={g.kind}>
                        <tr className={`border-b border-line align-top ${isOpen ? "bg-subtle/60" : "hover:bg-subtle/40"}`}>
                          <td className="py-3 pl-4">
                            <button type="button" aria-expanded={isOpen} aria-label={isOpen ? `Hide runs of ${jobLabel(g.kind)}` : `Show runs of ${jobLabel(g.kind)}`} onClick={() => setOpen(isOpen ? null : g.kind)}
                              className="grid size-6 place-items-center rounded text-ink-muted hover:bg-subtle"><ChevronDown size={16} className={isOpen ? "" : "-rotate-90"} aria-hidden /></button>
                          </td>
                          <td className="py-3 pr-4 font-medium">{jobLabel(g.kind)}</td>
                          <td className="hidden max-w-xs py-3 pr-4 text-xs text-ink-muted md:table-cell">{g.last.reason}</td>
                          <td className="whitespace-nowrap py-3 pr-4 text-xs tabular-nums">{g.runs.length} time{g.runs.length === 1 ? "" : "s"}{g.failures > 0 && <span className="ml-1.5 rounded-full bg-risk-high/10 px-2 py-0.5 font-semibold text-risk-high">{g.failures} failed</span>}</td>
                          <td className="whitespace-nowrap py-3 pr-4 text-xs text-ink-muted">{when(g.last.started_at ?? g.last.created_at)}</td>
                          <td className="max-w-sm py-3 pr-5 text-xs">
                            <span className={`inline-block max-w-full truncate rounded-full px-2 py-0.5 font-semibold ${s.tone === "bad" ? "bg-risk-high/10 text-risk-high" : "bg-risk-low/10 text-risk-low"}`} title={s.text}>{s.tone === "bad" ? "Failed" : s.text}</span>
                            {s.tone === "bad" && <span className="mt-1 block truncate text-ink-muted" title={g.last.error ?? ""}>{g.last.error}</span>}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="border-b border-line bg-subtle/60"><td /><td colSpan={5} className="pb-4 pr-5 pt-1">
                            <ul className="max-h-72 divide-y divide-line overflow-auto rounded-lg border border-line bg-surface text-xs">
                              {g.runs.map((r) => {
                                const rs = jobState(r, queue);
                                return (
                                  <li key={r.id} className="px-3 py-2">
                                    <span className="mr-3 whitespace-nowrap text-ink-muted">{when(r.started_at ?? r.created_at)}</span>
                                    <span className={rs.tone === "bad" ? "font-semibold text-risk-high" : "font-semibold text-risk-low"}>{rs.tone === "bad" ? "Failed" : rs.text}</span>
                                    {rs.tone === "bad" && r.error && <span className="mt-1 block break-all text-ink-muted">{r.error}</span>}
                                  </li>
                                );
                              })}
                            </ul>
                          </td></tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </>)}
    </section>
  );
}
