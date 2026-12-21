"use client";

// Stage 12: the passages kept as evidence and the ones rejected, then the model calls that decided it (when the answer
// model's evidence gate is on, exactly what it was shown and its reply).
import type { EvidenceItem, LlmCall, PassageRef } from "@/lib/api/debug";
import { LlmCalls } from "../llm-calls";
import { PassageCard } from "../passage-card";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

export function EvidenceOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<EvidenceItem>(run.run_id, stage.id, stage.started);
  if (error) return <ProblemNote message={error} />;
  if (!items) return <p className="text-sm text-ink-muted">Loading…</p>;
  const passages = items.filter((i): i is { kept: boolean } & PassageRef => "kept" in i);
  const calls = items.flatMap((i) => ("calls" in i ? i.calls : [])) as LlmCall[];
  const kept = passages.filter((p) => p.kept);
  const rejected = passages.filter((p) => !p.kept);
  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section>
          <h3 className="mb-1 text-sm font-semibold text-risk-low">Kept as evidence ({kept.length})</h3>
          <div className="grid gap-2">{kept.length ? kept.map((p) => <PassageCard key={p.seq} p={p} tone="kept" />)
            : <p className="text-sm text-ink-muted">None: the app then answers with the closest passages.</p>}</div>
        </section>
        <section>
          <h3 className="mb-1 text-sm font-semibold text-risk-high">Rejected ({rejected.length})</h3>
          <div className="grid gap-2">{rejected.map((p) => <PassageCard key={p.seq} p={p} tone="rejected" />)}</div>
        </section>
      </div>
      <section>
        <h3 className="mb-1 text-sm font-semibold">How it was decided</h3>
        <LlmCalls calls={calls} empty="No language-model call: the decision model or shared words decided." />
      </section>
    </div>
  );
}
