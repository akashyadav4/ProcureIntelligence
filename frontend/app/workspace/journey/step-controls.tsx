"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { setStepStatus } from "./journey-findings";

/** Marks a step as done by you (or back to in progress). The rail shows it. */
export function StepDone({ packageId, step, onChanged }: { packageId: string; step: number; onChanged: () => void }) {
  const [error, setError] = useState("");
  async function mark(status: "in_progress" | "done") {
    setError("");
    try { await setStepStatus(packageId, step, status); onChanged(); } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save."); }
  }
  return <div className="journey-finding-actions">
    <Button type="button" variant="outline" onClick={() => void mark("done")}>Mark this step done</Button>
    <Button type="button" variant="outline" onClick={() => void mark("in_progress")}>Back to in progress</Button>
    {error && <p role="alert" className="journey-error">{error}</p>}
  </div>;
}

export function Status({ error, busy, children }: { error?: string; busy?: boolean; children?: React.ReactNode }) {
  if (error) return <p role="alert" className="journey-error">{error}</p>;
  if (busy) return <p role="status">Working…</p>;
  return children ? <p role="status" className="journey-note">{children}</p> : null;
}
