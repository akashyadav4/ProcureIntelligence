"use client";

// Stage 15: the answer a user would see. Kept sentences carry their citations (passage numbers as in stage 6);
// dropped ones are struck through with the reason. Without an answer model these are quoted sentences.
import type { AnswerItem } from "@/lib/api/debug";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

export function AnswerOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<AnswerItem>(run.run_id, stage.id, stage.started);
  if (error) return <ProblemNote message={error} />;
  if (!items) return <p className="text-sm text-ink-muted">Loading…</p>;
  if (items.length === 0) {
    return <p className="text-sm text-ink-muted">No sentence: there was no evidence, or the model wrote nothing usable (see stage 14).</p>;
  }
  return (
    <ol className="grid gap-2 text-sm">
      {items.map((s, i) => (
        <li key={i} className={s.kept ? "rounded border border-line border-l-4 border-l-risk-low p-2"
          : "rounded border border-line border-l-4 border-l-risk-high p-2 opacity-80"}>
          <p className={s.kept ? "" : "line-through decoration-risk-high"}>{s.text}</p>
          <p className="mt-1 text-xs text-ink-muted">
            {s.kept ? `${s.how ?? "kept"} · cites ${(s.citations ?? []).map((c) => `#${c}`).join(", ") || "nothing"}`
              : `dropped: ${s.why}`}
          </p>
        </li>
      ))}
    </ol>
  );
}
