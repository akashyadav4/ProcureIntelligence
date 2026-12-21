"use client";

// Stage 13: exactly what the answer model receives: its system prompt, and the message with the numbered evidence
// passages and the question, character for character.
import type { PromptItem } from "@/lib/api/debug";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

export function PromptOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<PromptItem>(run.run_id, stage.id, stage.started);
  if (error) return <ProblemNote message={error} />;
  const it = items?.[0];
  if (!it) return <p className="text-sm text-ink-muted">Loading…</p>;
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <section className="min-w-0">
        <h3 className="mb-1 text-sm font-semibold">System prompt</h3>
        <pre className="max-h-[36rem] overflow-auto rounded border border-line bg-subtle p-3 text-xs whitespace-pre-wrap">{it.system}</pre>
      </section>
      <section className="min-w-0">
        <h3 className="mb-1 text-sm font-semibold">Message: the evidence and the question</h3>
        <pre className="max-h-[36rem] overflow-auto rounded border border-brand-2 bg-brand-soft p-3 text-xs whitespace-pre-wrap">{it.user}</pre>
      </section>
    </div>
  );
}
