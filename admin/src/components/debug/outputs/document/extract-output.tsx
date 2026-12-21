"use client";

// Stage 3: each page's picture, our text and the World Bank's text side by side, and how close the two are.
// Pages are coloured by that closeness, so the pages where extraction differs stand out.
import { useState } from "react";
import type { PageText } from "@/lib/api/debug";
import { PageImage } from "../../page-image";
import { PageStrip, type PageMark } from "../page-strip";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

function tone(s: number | null): PageMark["tone"] {
  if (s === null) return "none";
  return s >= 0.95 ? "good" : s >= 0.8 ? "fair" : "poor";
}

export function ExtractOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<PageText>(run.run_id, stage.id, stage.started);
  const [page, setPage] = useState(1);
  if (error) return <ProblemNote message={error} />;
  if (!items) return <p className="text-sm text-ink-muted">Loading…</p>;
  const it = items.find((p) => p.page === page) ?? items[0];
  const marks = items.map((p) => ({
    page: p.page, tone: tone(p.similarity),
    note: p.similarity === null ? "no comparison" : `${Math.round(p.similarity * 100)}% like the World Bank's text`,
  }));
  const hasPdf = run.has_pdf && page <= (run.page_sizes?.length ?? 0);

  return (
    <div className="grid gap-3">
      <PageStrip pages={marks} current={it.page} onPick={setPage} />
      <div className={`grid gap-3 ${hasPdf ? "xl:grid-cols-3" : "lg:grid-cols-2"}`}>
        {hasPdf && (
          <section>
            <h3 className="mb-1 text-sm font-semibold">Page {it.page}</h3>
            <PageImage runId={run.run_id} page={it.page} />
          </section>
        )}
        <TextColumn title="Our text (from the PDF)" text={it.ours} empty="No PDF text for this page." />
        <TextColumn
          title={`World Bank's text${it.similarity !== null ? ` · ${Math.round(it.similarity * 100)}% the same words` : ""}`}
          text={it.world_bank}
          empty={run.bank_text ? "The World Bank's text has no page here." : "No World Bank text for this document."}
        />
      </div>
    </div>
  );
}

function TextColumn({ title, text, empty }: { title: string; text: string | null; empty: string }) {
  return (
    <section className="min-w-0">
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      {text ? (
        <pre className="max-h-[36rem] overflow-auto rounded border border-line bg-subtle p-3 text-xs whitespace-pre-wrap">{text}</pre>
      ) : (
        <p className="text-sm text-ink-muted">{empty}</p>
      )}
    </section>
  );
}
