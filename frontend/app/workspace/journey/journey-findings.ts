"use client";

import { useCallback, useEffect, useState } from "react";
import { journeyRequest, useJourney } from "./journey-client";
import type { Finding } from "./journey-data";

/** The stored findings of one scope and step, plus helpers to replace them after a run and to record a decision. */
export function useFindings(scope: "project" | "package", id: string, step: number, onChanged: () => void) {
  const loaded = useJourney<{ findings: Finding[] }>("findings", id, { scope, step: String(step) });
  const [local, setLocal] = useState<Finding[]>();
  useEffect(() => setLocal(undefined), [id]);   // eslint-disable-line react-hooks/set-state-in-effect
  const findings = local ?? loaded.data?.findings ?? [];
  const decide = useCallback(async (finding: Finding, decision: "accept" | "edit" | "reject", reason: string) => {
    const saved = await decideFinding(finding, decision, reason);
    setLocal((findings) => (findings ?? loaded.data?.findings ?? []).map((f) => (f.id === saved.id ? saved : f)));
    onChanged();
  }, [loaded.data, onChanged]);
  return { findings, setFindings: setLocal, decide, loading: loaded.loading, error: loaded.error };
}

export async function setStepStatus(packageId: string, step: number, status: "not_started" | "in_progress" | "done") {
  await journeyRequest("PUT", `packages/state/${step}`, { id: packageId, body: { status } });
}

export async function decideFinding(finding: Finding, decision: "accept" | "edit" | "reject", reason: string): Promise<Finding> {
  return journeyRequest<Finding>("PATCH", `findings/${finding.id}`, { body: { decision, reason } });
}
