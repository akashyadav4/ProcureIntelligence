"use client";

// Stage 4: each table found in the PDF, drawn as a box on its page next to the rows it was rebuilt into, so it is
// easy to see whether the structure (header, rows, columns) survived. Tables not used for search say so.
import { useState } from "react";
import type { TableItem } from "@/lib/api/debug";
import { cn } from "@/lib/utils";
import { PageImage } from "../../page-image";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

export function TablesOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<TableItem>(run.run_id, stage.id, stage.started);
  const [n, setN] = useState(1);
  if (error) return <ProblemNote message={error} />;
  if (!items) return <p className="text-sm text-ink-muted">Loading…</p>;
  if (items.length === 0) return <p className="text-sm text-ink-muted">No tables were found in this PDF.</p>;
  const t = items.find((x) => x.n === n) ?? items[0];
  const onPage = items.filter((x) => x.page === t.page && x.bbox);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <ul className="max-h-[40rem] overflow-y-auto text-sm" aria-label="Tables">
        {items.map((x) => (
          <li key={x.n}>
            <button onClick={() => setN(x.n)}
              className={cn("w-full rounded px-2 py-1.5 text-left hover:bg-subtle", x.n === t.n && "bg-brand-soft")}>
              <span className="block truncate font-medium">{x.caption ?? `Table ${x.n}`}</span>
              <span className="text-xs text-ink-muted">
                page {x.page} · {x.n_rows} rows × {x.n_cols} cols{x.searched ? ` · ${x.passages} passage${x.passages === 1 ? "" : "s"}` : " · not searched"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <section>
          <h3 className="mb-1 text-sm font-semibold">Page {t.page}: where it was found</h3>
          <PageImage runId={run.run_id} page={t.page} size={run.page_sizes?.[t.page - 1]}
            boxes={onPage.map((x) => ({ bbox: x.bbox!, label: x.n === t.n ? `Table ${x.n}` : `${x.n}`, tone: "table" as const }))} />
        </section>
        <section className="min-w-0">
          <h3 className="mb-1 text-sm font-semibold">What it was rebuilt into</h3>
          {!t.searched && (
            <p className="mb-2 text-xs text-risk-medium">On the completion report&apos;s data-sheet pages: kept, but left out of search.</p>
          )}
          <div className="max-h-[36rem] overflow-auto rounded border border-line">
            <table className="w-full text-xs">
              <thead className="bg-subtle">
                <tr>{t.rows[0]?.map((c, i) => <th key={i} className="border-b border-line px-2 py-1 text-left font-semibold">{c}</th>)}</tr>
              </thead>
              <tbody>
                {t.rows.slice(1).map((r, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    {r.map((c, j) => <td key={j} className="px-2 py-1 align-top">{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
