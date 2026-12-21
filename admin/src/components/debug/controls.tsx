"use client";

// Play, Pause, Step and Reset for the open run, and its status. Pause stops at the next safe point (between pages,
// tables or passages); everything finished by then can be inspected. Step runs one stage and pauses again.
import { Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DebugRun } from "@/lib/api/debug";

const STATUS_TEXT: Record<DebugRun["status"], string> = {
  ready: "Ready: press Play to run every stage, or Step for one at a time.",
  running: "Running…",
  paused: "Paused: finished stages can be inspected. Play continues.",
  done: "Complete: select any stage to inspect it.",
  failed: "A stage failed: select it for details.",
  stopped: "Stopped.",
  interrupted: "Interrupted (the backend restarted): Play continues from the first unfinished stage.",
};

export function Controls({ run, busy, onAction }: {
  run: DebugRun;
  busy: boolean;
  onAction: (action: "play" | "pause" | "step" | "reset") => void;
}) {
  const running = run.status === "running";
  const finished = run.status === "done";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {running ? (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => onAction("pause")}><Pause aria-hidden /> Pause</Button>
      ) : (
        <Button size="sm" disabled={busy || finished} onClick={() => onAction("play")}><Play aria-hidden /> Play</Button>
      )}
      <Button size="sm" variant="outline" disabled={busy || running || finished} onClick={() => onAction("step")}>
        <StepForward aria-hidden /> Step
      </Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => onAction("reset")}><RotateCcw aria-hidden /> Reset</Button>
      <span className="ml-2 text-sm text-ink-muted" aria-live="polite">{STATUS_TEXT[run.status]}</span>
      {run.error && run.status === "failed" && <span className="text-sm text-risk-high">{run.error}</span>}
    </div>
  );
}
