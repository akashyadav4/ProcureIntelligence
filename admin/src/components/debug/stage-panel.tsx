"use client";

// The panel for the stage clicked on the canvas: what it produced (Output), the settings it actually used
// (Parameters), what it was given (Input: the stage before it and its result), and how long it took (Timing).
import { useState } from "react";
import type { DebugRun, DebugStage } from "@/lib/api/debug";
import { cn } from "@/lib/utils";
import { headline } from "./headline";
import { KeyValues } from "./key-values";
import { OUTPUTS } from "./outputs";

const TABS = ["Output", "Parameters", "Input", "Timing"] as const;
type Tab = (typeof TABS)[number];

export function StagePanel({ run, stage }: { run: DebugRun; stage: DebugStage }) {
  const [tab, setTab] = useState<Tab>("Output");
  const row = run.stages.filter((s) => s.part === stage.part);
  const before = row[row.indexOf(stage) - 1];
  const Output = OUTPUTS[stage.id];

  return (
    <section className="rounded-lg border border-line" aria-label={`Stage ${stage.number}: ${stage.name}`}>
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-4 py-3">
        <h2 className="text-lg font-semibold">{stage.number}. {stage.name}</h2>
        <p className="text-sm text-ink-muted">{stage.does}</p>
      </header>
      <nav className="flex gap-1 overflow-x-auto tabs-scroll border-b border-line px-2 text-sm" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2", tab === t ? "border-brand font-medium" : "border-transparent text-ink-muted hover:text-foreground")}>
            {t}
          </button>
        ))}
      </nav>
      <div className="p-4">
        {stage.status === "waiting" && <p className="text-sm text-ink-muted">Not run yet.</p>}
        {stage.status === "running" && (
          <p className="text-sm text-ink-muted">
            Running{stage.progress ? `: ${stage.progress.note} ${stage.progress.done} / ${stage.progress.total}` : "…"}
          </p>
        )}
        {stage.status === "failed" && (
          <pre className="overflow-auto rounded border border-risk-high bg-risk-high-soft p-3 text-xs whitespace-pre-wrap text-risk-high">{stage.error}</pre>
        )}
        {stage.status === "done" && tab === "Output" && (
          <div className="grid gap-4">
            <KeyValues values={stage.summary} />
            {Output && <Output run={run} stage={stage} />}
          </div>
        )}
        {stage.status === "done" && tab === "Parameters" && <KeyValues values={stage.params} empty="No settings: this stage only reads." />}
        {tab === "Input" && stage.status !== "waiting" && (
          before ? (
            <p className="text-sm">
              From stage {before.number}, <button className="font-medium underline" onClick={() => setTab("Output")}>{before.name}</button>:{" "}
              {before.status === "done" ? headline(before) || "done" : before.status}.
            </p>
          ) : (
            <KeyValues values={{ "way in": run.way, file: run.filename, report: run.doc_id ?? run.matched_doc_id, title: run.title }} />
          )
        )}
        {tab === "Timing" && stage.status !== "waiting" && (
          <KeyValues values={{ started: stage.started, took: stage.ms != null ? `${(stage.ms / 1000).toFixed(2)} s` : "still running" }} />
        )}
      </div>
    </section>
  );
}
