import { ArrowUpRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDate, sourceUrl, type ProjectDocument } from "../monitoring/monitoring-data";
import { MonitoringState } from "../monitoring/monitoring-detail";
import type { ProcurementTimeline } from "./package-timeline-data";

function publishedPdf(value: string | undefined) {
  if (!value) return undefined;
  const { hostname, pathname, search } = new URL(value);
  if (!["documents.worldbank.org", "documents1.worldbank.org"].includes(hostname)) return undefined;
  if (!/^\/curated\/[a-z]{2}\/\d+\/pdf\/[^/]+\.pdf$/i.test(pathname)) return undefined;
  return "https://documents1.worldbank.org" + pathname + search;
}

function planSource(plan: ProcurementTimeline["plan"] | undefined, documents: ProjectDocument[]) {
  const document = plan
    ? documents.find(({ docId }) => docId === plan.docId)
    : documents
      .filter(({ title, type }) => [title, type].some((value) => /^procurement plans?\b/i.test(value?.trim() ?? "")))
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];
  const documentPdf = sourceUrl(document?.pdfUrl);
  const planUrl = sourceUrl(plan?.url);
  const original = documentPdf ?? planUrl ?? sourceUrl(document?.textUrl);
  const viewerPdf = publishedPdf(documentPdf) ?? publishedPdf(planUrl);
  const isPdf = original && new URL(original).pathname.toLowerCase().endsWith(".pdf");
  return { original, isPdf, viewerPdf, date: plan?.date ?? document?.date, title: document?.title?.trim() };
}

function PlanPdf({ url }: { url: string }) {
  const [result, setResult] = useState<{ viewerUrl: string } | { error: true }>();
  useEffect(() => {
    const controller = new AbortController();
    let viewerUrl: string | undefined;

    async function load() {
      if (navigator.pdfViewerEnabled === false) {
        if (!controller.signal.aborted) setResult({ error: true });
        return;
      }
      try {
        const response = await fetch(url, {
          credentials: "omit",
          redirect: "error",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]),
        });
        if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "application/pdf") throw new Error();
        const pdf = await response.blob();
        if (await pdf.slice(0, 5).text() !== "%PDF-") throw new Error();
        if (controller.signal.aborted) return;
        // The public file supports direct downloads. The viewer renders a local copy.
        viewerUrl = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
        setResult({ viewerUrl });
      } catch {
        if (!controller.signal.aborted) setResult({ error: true });
      }
    }
    void load();
    return () => {
      controller.abort();
      if (viewerUrl) URL.revokeObjectURL(viewerUrl);
    };
  }, [url]);

  if (!result) return <p role="status">Loading the procurement plan PDF…</p>;
  if ("error" in result) return <p role="alert">The PDF viewer is unavailable. Open the original PDF to read the plan.</p>;
  return <iframe className="package-plan-pdf" title="Procurement plan PDF" src={result.viewerUrl + "#view=FitH"} />;
}

export function PackagePlan({ plan, documents = [], request }: {
  plan?: ProcurementTimeline["plan"];
  documents?: ProjectDocument[];
  request?: { data?: object; error?: string; retry: () => void };
}) {
  const source = planSource(plan, documents);

  return <section className="package-plan" aria-labelledby="package-plan-title">
    <header className="package-plan-header">
      <div>
        <h2 id="package-plan-title" className="sr-only">Procurement plan</h2>
        {source.date && <p>Published <time dateTime={source.date}>{formatDate(source.date)}</time></p>}
        {source.title && !/^procurement plan$/i.test(source.title) && <p className="package-plan-source-title">{source.title}</p>}
      </div>
      {source.original && <Button asChild variant="outline">
        <a href={source.original} target="_blank" rel="noreferrer">
          {source.isPdf ? "Open original PDF" : "Open source document"} <ArrowUpRight aria-hidden="true" />
        </a>
      </Button>}
    </header>
    {source.viewerPdf ? <PlanPdf key={source.viewerPdf} url={source.viewerPdf} />
      : source.original ? <p>Open the source document to read the plan.</p>
        : request && (!request.data || request.error)
          ? <MonitoringState resource="procurement plan" retry={request.retry} error={request.error} />
          : <p>No procurement plan document is available for this package.</p>}
  </section>;
}
