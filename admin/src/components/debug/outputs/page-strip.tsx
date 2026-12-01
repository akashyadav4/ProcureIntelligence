"use client";

// A row of page numbers to choose a page from. Each can carry a tone (e.g. how close its text is to the World Bank's)
// and a small count (e.g. passages on that page).
import { cn } from "@/lib/utils";

export interface PageMark {
  page: number;
  tone?: "good" | "fair" | "poor" | "none";
  note?: string;
}

const TONE = {
  good: "border-risk-low text-risk-low",
  fair: "border-risk-medium text-risk-medium",
  poor: "border-risk-high text-risk-high",
  none: "border-line text-ink-muted",
};

export function PageStrip({ pages, current, onPick }: { pages: PageMark[]; current: number; onPick: (p: number) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="tablist" aria-label="Pages">
      {pages.map((p) => (
        <button key={p.page} role="tab" aria-selected={p.page === current} title={p.note}
          onClick={() => onPick(p.page)}
          className={cn("min-w-8 rounded border px-1.5 py-0.5 text-xs tabular-nums",
            TONE[p.tone ?? "none"], p.page === current && "bg-brand text-on-brand border-brand")}>
          {p.page}
        </button>
      ))}
    </div>
  );
}
