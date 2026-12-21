"use client";

// Stage 2: the opening the classifier read, and the decision model's probability for each kind (when it was asked).
import type { IdentifyItem } from "@/lib/api/debug";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

export function IdentifyOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<IdentifyItem>(run.run_id, stage.id, stage.started);
  if (error) return <ProblemNote message={error} />;
  const it = items?.[0];
  if (!it) return <p className="text-sm text-ink-muted">Loading…</p>;
  const scores = Object.entries(it.scores ?? {}).sort((a, b) => b[1] - a[1]);
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section>
        <h3 className="mb-1 text-sm font-semibold">What the classifier read</h3>
        <pre className="max-h-80 overflow-auto rounded border border-line bg-subtle p-3 text-xs whitespace-pre-wrap">{it.opening}</pre>
      </section>
      <section>
        <h3 className="mb-1 text-sm font-semibold">Decision model</h3>
        {scores.length === 0 ? (
          <p className="text-sm text-ink-muted">Not asked: the title phrase decided, or the decision model is off.</p>
        ) : (
          <ul className="grid gap-1.5 text-sm">
            {scores.map(([kind, p]) => (
              <li key={kind} className="grid grid-cols-[10rem_1fr_3rem] items-center gap-2">
                <span className="truncate">{kind.replaceAll("_", " ")}</span>
                <span className="h-2 rounded bg-subtle"><span className="block h-2 rounded bg-brand" style={{ width: `${p * 100}%` }} /></span>
                <span className="text-right tabular-nums">{Math.round(p * 100)}%</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
