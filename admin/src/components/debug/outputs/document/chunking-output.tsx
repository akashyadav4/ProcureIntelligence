"use client";

// Stage 6: the passages page by page. Pick a page to see its picture (with its table and figure boxes) next to the
// passages that start on it, each with its anchor, kind and size. Passages that could not be placed on a page are
// listed under "not placed".
import { useMemo, useState } from "react";
import type { FigureItem, PassageItem, TableItem } from "@/lib/api/debug";
import { cn } from "@/lib/utils";
import { PageImage, type PageBox } from "../../page-image";
import { PageStrip } from "../page-strip";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

const KIND = {
  text: "border-l-brand",
  grid: "border-l-brand-2",
  figure: "border-l-risk-medium",
  table: "border-l-line opacity-60",
  media: "border-l-risk-low",
} as Record<string, string>;

export function ChunkingOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<PassageItem>(run.run_id, stage.id, stage.started);
  const tables = useItems<TableItem>(run.run_id, "tables", stage.started).items ?? [];
  const figures = useItems<FigureItem>(run.run_id, "figures", stage.started).items ?? [];
  const [page, setPage] = useState<number | "none">(1);

  const byPage = useMemo(() => {
    const m = new Map<number | "none", PassageItem[]>();
    for (const p of items ?? []) m.set(p.page ?? "none", [...(m.get(p.page ?? "none") ?? []), p]);
    return m;
  }, [items]);

  if (error) return <ProblemNote message={error} />;
  if (!items) return <p className="text-sm text-ink-muted">Loading…</p>;
  const nPages = Math.max(run.page_sizes?.length ?? 0, ...items.map((p) => p.page ?? 0));
  const marks = Array.from({ length: nPages }, (_, i) => {
    const count = byPage.get(i + 1)?.length ?? 0;
    return { page: i + 1, tone: count ? ("good" as const) : ("none" as const), note: `${count} passages start here` };
  });
  const shown = byPage.get(page) ?? [];
  const boxes: PageBox[] = typeof page === "number" ? [
    ...tables.filter((t) => t.page === page && t.bbox).map((t) => ({ bbox: t.bbox!, label: `Table ${t.n}`, tone: "table" as const })),
    ...figures.filter((f) => f.page === page).map((f) => ({ bbox: f.bbox, label: `Figure ${f.n}`, tone: "figure" as const })),
  ] : [];

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <PageStrip pages={marks} current={typeof page === "number" ? page : -1} onPick={setPage} />
        {byPage.has("none") && (
          <button onClick={() => setPage("none")}
            className={cn("rounded border border-risk-medium px-2 py-0.5 text-xs text-risk-medium", page === "none" && "bg-risk-medium-soft")}>
            not placed ({byPage.get("none")!.length})
          </button>
        )}
      </div>
      <div className={cn("grid gap-3", typeof page === "number" && run.has_pdf && "xl:grid-cols-2")}>
        {typeof page === "number" && run.has_pdf && page <= (run.page_sizes?.length ?? 0) && (
          <section>
            <h3 className="mb-1 text-sm font-semibold">Page {page}</h3>
            <PageImage runId={run.run_id} page={page} size={run.page_sizes?.[page - 1]} boxes={boxes} />
          </section>
        )}
        <section className="min-w-0">
          <h3 className="mb-1 text-sm font-semibold">
            {shown.length} passage{shown.length === 1 ? "" : "s"} {page === "none" ? "not placed on a page" : `starting on page ${page}`}
          </h3>
          <ol className="grid max-h-[40rem] gap-2 overflow-y-auto">
            {shown.map((p) => (
              <li key={p.seq} className={cn("rounded border border-line border-l-4 p-2 text-xs", KIND[p.kind] ?? "border-l-line")}>
                <div className="mb-1 flex flex-wrap gap-x-3 text-ink-muted">
                  <span className="font-semibold text-foreground">#{p.seq}</span>
                  <span>{p.section}{p.para ? ` · ${p.para}` : ""}</span>
                  <span>{p.kind}{p.searched ? "" : " (kept, not searched)"}</span>
                  <span>{p.n_chars.toLocaleString()} chars</span>
                  {p.parents && <span>re-split from {p.parents.join(", ")}</span>}
                </div>
                <p className="whitespace-pre-wrap">{p.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
