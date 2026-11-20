"use client";

// The Debugging tab: choose a document, run it through the pipeline stage by stage, and inspect any stage.
// While a run is working the page asks for its state twice a second, so the canvas shows stages starting and
// finishing as they happen; a paused, finished or failed run is not polled. Full screen (the canvas's corner button,
// Esc to close) shows the controls, canvas and stage panel over the whole window.
import { useCallback, useEffect, useState } from "react";
import { useFullScreen } from "@/components/data/diagram";
import { debugApi, type DebugRun } from "@/lib/api/debug";
import { cn } from "@/lib/utils";
import { DebugCanvas } from "./canvas";
import { QuestionBox } from "./question-box";
import { Controls } from "./controls";
import { RunPicker } from "./run-picker";
import { StagePanel } from "./stage-panel";

const POLL_MS = 500;

export function DebugView() {
  const [run, setRun] = useState<DebugRun | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useFullScreen();

  const open = useCallback((r: DebugRun | string) => {
    setError(null);
    setSelected(null);
    if (typeof r === "string") debugApi.run(r).then(setRun).catch((e) => setError((e as Error).message));
    else setRun(r);
  }, []);

  // follow a working run
  const working = run?.status === "running";
  useEffect(() => {
    if (!working || !run) return;
    const t = setInterval(() => {
      debugApi.run(run.run_id).then(setRun).catch((e) => setError((e as Error).message));
    }, POLL_MS);
    return () => clearInterval(t);
  }, [working, run?.run_id]); // eslint-disable-line react-hooks/exhaustive-deps -- poll per run, not per state change

  async function ask(question: string) {
    if (!run) return;
    setBusy(true);
    setError(null);
    try {
      const next = await debugApi.ask(run.run_id, question);
      setRun({ ...next, status: "running" });   // the question stages start at once; the poll follows them
      setSelected("question");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "play" | "pause" | "step" | "reset") {
    if (!run) return;
    setBusy(true);
    try {
      const next = await debugApi.control(run.run_id, action);
      // play and step start a thread: show it as running at once, the poll then takes over
      setRun(action === "play" || action === "step" ? { ...next, status: "running" } : next);
      if (action === "reset") setSelected(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const stage = run?.stages.find((s) => s.id === selected) ?? null;

  return (
    <div className="grid gap-5">
      <p className="text-sm text-ink-muted">
        Runs one document through the same code the pipeline uses, in a sandbox: nothing here is added to the corpus,
        the search index or the event log.
      </p>
      <RunPicker current={run?.run_id ?? null} onOpen={open} />
      {error && <p role="alert" className="text-sm text-risk-high">{error}</p>}
      {run && (
        <div className={cn("grid gap-3", full && "fixed inset-0 z-50 content-start overflow-y-auto bg-background p-4")}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">{run.title?.trim() || run.filename}</h2>
            <span className="text-xs text-ink-muted">
              {run.way === "corpus" ? `corpus report ${run.doc_id}` : `upload${run.matched_doc_id ? ` (same file as corpus report ${run.matched_doc_id})` : ""}`}
              {" · run "}{run.run_id}
            </span>
          </div>
          <Controls run={run} busy={busy} onAction={act} />
          <QuestionBox key={`${run.run_id}-${run.question ?? ""}`} run={run} busy={busy || run.status === "running"} onAsk={ask} />
          <DebugCanvas stages={run.stages} status={run.status} selected={selected} onSelect={setSelected}
            full={full} onToggleFull={() => setFull(!full)} />
          {stage ? <StagePanel key={`${run.run_id}-${stage.id}`} run={run} stage={stage} />
            : <p className="text-sm text-ink-muted">Click a stage to inspect what it was given, its settings and what it produced.</p>}
        </div>
      )}
    </div>
  );
}
