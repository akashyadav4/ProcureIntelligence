"use client";

// Stage 8: each text passage with the decision model's tag and every option's probability (step 1), and, for the
// passages tagged as a problem, the language model's check with the exact question it was asked and its reply (step 2).
import { useState } from "react";
import type { TaggingItem } from "@/lib/api/debug";
import { cn } from "@/lib/utils";
import { LlmCalls } from "../llm-calls";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

const NONE = "none of these";

export function TaggingOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<TaggingItem>(run.run_id, stage.id, stage.started);
  const [open, setOpen] = useState<number | null>(null);
  if (error) return <ProblemNote message={error} />;
  if (!items) return <p className="text-sm text-ink-muted">Loading…</p>;
  if (items.length === 0) return <p className="text-sm text-ink-muted">No text passages were tagged.</p>;
  return (
    <ul className="grid gap-2">
      {items.map((t) => (
        <li key={t.seq} className="rounded border border-line">
          <button onClick={() => setOpen(open === t.seq ? null : t.seq)} aria-expanded={open === t.seq}
            className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2 text-left text-xs hover:bg-subtle">
            <span className="font-semibold">#{t.seq}</span>
            <span className={cn("rounded px-1.5 py-0.5", t.tag === NONE ? "bg-subtle text-ink-muted" : "bg-risk-medium-soft text-risk-medium")}>
              {t.tag} · {Math.round(t.confidence * 100)}%
            </span>
            {t.check && (
              <span className={t.check.error ? "text-risk-high" : t.check.problem ? "text-risk-high" : "text-risk-low"}>
                check: {t.check.error ? "failed" : t.check.problem ? `problem (${t.check.kind ?? "kind unknown"})` : "no problem described"}
              </span>
            )}
            <span className="min-w-0 flex-1 truncate text-ink-muted">{t.text}</span>
          </button>
          {open === t.seq && (
            <div className="grid grid-cols-1 gap-3 border-t border-line p-3 lg:grid-cols-2">
              <section>
                <h4 className="mb-1 text-xs font-semibold">Step 1: the decision model&apos;s probabilities</h4>
                <ul className="grid gap-1 text-xs">
                  {Object.entries(t.probs).map(([k, v]) => (
                    <li key={k} className="grid grid-cols-[12rem_1fr_3rem] items-center gap-2">
                      <span className="truncate">{k}</span>
                      <span className="h-2 rounded bg-subtle"><span className="block h-2 rounded bg-brand" style={{ width: `${v * 100}%` }} /></span>
                      <span className="text-right tabular-nums">{Math.round(v * 100)}%</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs whitespace-pre-wrap text-ink-muted">{t.text}</p>
              </section>
              <section>
                <h4 className="mb-1 text-xs font-semibold">Step 2: the language model&apos;s check</h4>
                {t.check ? <LlmCalls calls={t.check.calls} /> : (
                  <p className="text-xs text-ink-muted">Not asked: step 1 tagged this passage &quot;{NONE}&quot;.</p>
                )}
              </section>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
