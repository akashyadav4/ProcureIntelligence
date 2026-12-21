"use client";

// Stage 7: every embedded passage with its vector's length and first values: enough to see that each passage got a
// vector and that they differ (identical or zero vectors would show at once).
import type { EmbeddingItem } from "@/lib/api/debug";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

export function EmbeddingOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<EmbeddingItem>(run.run_id, stage.id, stage.started);
  if (error) return <ProblemNote message={error} />;
  if (!items) return <p className="text-sm text-ink-muted">Loading…</p>;
  if (items.length === 0) return <p className="text-sm text-ink-muted">Nothing was embedded.</p>;
  return (
    <div className="max-h-[32rem] overflow-auto rounded border border-line">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-subtle text-left">
          <tr><th className="px-2 py-1">#</th><th className="px-2 py-1">Section</th><th className="px-2 py-1">Kind</th>
            <th className="px-2 py-1">Length</th><th className="px-2 py-1">First values</th></tr>
        </thead>
        <tbody>
          {items.map((e) => (
            <tr key={e.seq} className="border-t border-line">
              <td className="px-2 py-1 tabular-nums">{e.seq}</td>
              <td className="max-w-64 truncate px-2 py-1">{e.section}</td>
              <td className="px-2 py-1">{e.kind}</td>
              <td className="px-2 py-1 tabular-nums">{e.norm}</td>
              <td className="px-2 py-1 font-mono tabular-nums">{e.first_values.join("  ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
