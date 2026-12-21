"use client";

// Stage 5: every figure cut out of the PDF, with the caption found beside it and the vision model's description.
// For a chart, this is all that is kept: the values plotted in it are not read.
import { debugApi, type FigureItem } from "@/lib/api/debug";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

export function FiguresOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<FigureItem>(run.run_id, stage.id, stage.started);
  if (error) return <ProblemNote message={error} />;
  if (!items) return <p className="text-sm text-ink-muted">Loading…</p>;
  if (items.length === 0) return <p className="text-sm text-ink-muted">No figures were found in this PDF.</p>;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((f) => (
        <figure key={f.n} className="rounded-lg border border-line p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- an image the backend cut from this run's PDF */}
          <img src={debugApi.figureImage(run.run_id, f.n)} alt={f.caption ?? `Figure ${f.n}`} className="w-full rounded bg-white" />
          <figcaption className="mt-2 grid gap-1 text-sm">
            <span className="text-xs text-ink-muted">Page {f.page} · {f.searched ? "becomes a search passage" : "not searched (no caption or description)"}</span>
            <span><span className="text-ink-muted">Caption: </span>{f.caption ?? "none found"}</span>
            <span>
              <span className="text-ink-muted">Model&apos;s description: </span>
              {f.description ?? (f.description_error ? <span className="text-risk-high">{f.description_error}</span> : "vision model off")}
            </span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
