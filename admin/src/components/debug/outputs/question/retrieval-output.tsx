"use client";

// Stage 11: for each query (the question, then each reworded query), what keyword search and semantic search found on
// their own (passage numbers, best first) next to what fusion made of them; then the candidates all queries gave.
// A passage number's tooltip shows its text (from stage 6).
import { useMemo } from "react";
import type { PassageItem, RetrievalItem } from "@/lib/api/debug";
import { PassageCard } from "../passage-card";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

export function RetrievalOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<RetrievalItem>(run.run_id, stage.id, stage.started);
  const passages = useItems<PassageItem>(run.run_id, "chunking", stage.started).items;
  const text = useMemo(() => new Map((passages ?? []).map((p) => [p.seq, p.text])), [passages]);
  if (error) return <ProblemNote message={error} />;
  if (!items) return <p className="text-sm text-ink-muted">Loading…</p>;

  return (
    <div className="grid gap-5">
      {items.map((it, i) => it.query === null ? (
        <section key="merged">
          <h3 className="mb-1 text-sm font-semibold">Candidates from all queries ({it.merged.length}), handed to the evidence check</h3>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">{it.merged.map((p) => <PassageCard key={p.seq} p={p} />)}</div>
        </section>
      ) : (
        <section key={i} className="rounded-lg border border-line p-3">
          <h3 className="mb-2 text-sm font-semibold">{i === 0 ? "The question" : `Reworded query ${i}`}: <span className="font-normal">{it.query}</span></h3>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[12rem_12rem_minmax(0,1fr)]">
            <Ranking title="Keyword (BM25)" seqs={it.bm25} text={text} />
            <Ranking title="Meaning (vectors)" seqs={it.vector} text={text} />
            <div>
              <h4 className="mb-1 text-xs font-semibold">Fused (reciprocal rank fusion)</h4>
              <div className="grid gap-2">{it.fused.map((p) => <PassageCard key={p.seq} p={p} />)}</div>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}

function Ranking({ title, seqs, text }: { title: string; seqs: number[] | null; text: Map<number, string> }) {
  return (
    <div>
      <h4 className="mb-1 text-xs font-semibold">{title}</h4>
      {seqs === null ? <p className="text-xs text-ink-muted">Off: no vectors.</p>
        : seqs.length === 0 ? <p className="text-xs text-ink-muted">Nothing matched.</p> : (
          <ol className="flex flex-wrap gap-1">
            {seqs.map((s, rank) => (
              <li key={s} title={`rank ${rank + 1}: ${text.get(s)?.slice(0, 300) ?? ""}`}
                className="rounded border border-line px-1.5 py-0.5 text-xs tabular-nums">#{s}</li>
            ))}
          </ol>
        )}
    </div>
  );
}
