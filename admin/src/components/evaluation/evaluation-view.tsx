"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import type { EvaluationResponse } from "@/lib/api/types";
import { hasRole, useAuth } from "@/components/auth";
import { Button } from "@/components/ui/button";
import { JobStatus } from "@/components/job-status";
import { ComparisonsView } from "./comparisons";
import { Labelling } from "./labelling";
import { ModelsView } from "./models-view";
import { QualityChart } from "./quality-chart";
import { QualitySummary } from "./quality-summary";
import { RunsTable } from "./runs-table";
import { ProblemNote } from "@/components/ui/empty-state";

// Hidden 2026-10-28, not removed: the queue for labelling evaluation data is a tool for the people who maintain the
// evaluation set. Set to true to bring it back.
const SHOW_LABELLING = false;

/** One screen of the Quality area: the overview (headline numbers, the chart over time, every run), the comparisons of candidate
 * changes with what is live, or the prediction model. Each has its own page and sidebar entry. */
export function EvaluationView({ part = "overview" }: { part?: "overview" | "comparisons" | "model" }) {
  const [data, setData] = useState<EvaluationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const { user } = useAuth();
  const admin = hasRole(user?.role, "admin");   // the page is admin-only; kept for a read-only role later
  const load = useCallback(() => api.evaluation().then(setData).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    load();
  }, [load]);

  async function run(answers: boolean) {
    try {
      const r = await api.runEvaluation(answers);
      if (r.queued) { setJobId(r.queued); setNote(null); return; }
      // one is already waiting or running: follow that one
      const waiting = (await api.jobs()).jobs.find((j) => j.kind === "evaluate" && (j.status === "pending" || j.status === "running"));
      setJobId(waiting?.id ?? null); setNote(waiting ? null : r.note);
    } catch (e) {
      setNote((e as Error).message);
    }
  }

  if (error) return <ProblemNote message={error} />;
  if (!data) return <p className="text-sm text-ink-muted">Loading…</p>;
  return (
    <div className="space-y-6">
      {part === "overview" && (
        <>
          <QualitySummary data={data} />
          {admin && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Button variant="outline" size="sm" className="min-h-10 border-brand px-4 font-semibold text-brand hover:bg-brand-soft" onClick={() => run(false)}>Measure search again</Button>
              <Button size="sm" className="min-h-10 px-4 font-semibold" onClick={() => run(true)}>Measure everything · about 10 min</Button>
              {jobId && <JobStatus key={jobId} id={jobId} onDone={load} />}
              {note && <span className="text-ink-muted">{note}</span>}
            </div>
          )}
          <Section title="Quality over time">
            <p className="mb-3 text-xs text-ink-muted">Each run scores the evaluation questions. Dashed lines mark a change made between runs; hover a run to see which.</p>
            <QualityChart runs={data.quality} />
          </Section>
          <Section title={`Every run (${data.quality.length})`} flush><RunsTable runs={data.quality} /></Section>
        </>
      )}
      {part === "comparisons" && <ComparisonsView data={data.comparisons} onChanged={load} />}
      {part === "model" && <section className="overflow-hidden rounded-xl border border-line bg-surface p-5"><ModelsView data={data.models} /></section>}
      {/* Feedback to review is in Settings. */}
      {SHOW_LABELLING && part === "overview" && <Section title="Labelling queue"><Labelling /></Section>}
    </div>
  );
}

function Section({ title, action, flush, children }: { title: string; action?: React.ReactNode; flush?: boolean; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}
