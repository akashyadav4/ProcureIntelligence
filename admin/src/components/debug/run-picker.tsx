"use client";

// Choosing what to inspect: upload a PDF (the upload path), pick a report already in the corpus (the fetched path,
// which uses the World Bank's own text), or reopen an earlier run.
import { useEffect, useRef, useState } from "react";
import { FileUp, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { debugApi, type CorpusReport, type DebugRun, type DebugRunListing } from "@/lib/api/debug";

export function RunPicker({ current, onOpen }: { current: string | null; onOpen: (run: DebugRun | string) => void }) {
  const [runs, setRuns] = useState<DebugRunListing[]>([]);
  const [query, setQuery] = useState("");
  const [reports, setReports] = useState<CorpusReport[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    debugApi.runs().then((r) => setRuns(r.runs)).catch((e) => setError((e as Error).message));
  }, [current]);

  // search the corpus as the admin types, a moment after the last key
  useEffect(() => {
    const t = setTimeout(() => {
      debugApi.corpus(query).then((r) => setReports(r.reports)).catch((e) => setError((e as Error).message));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  async function start(make: () => Promise<DebugRun>) {
    setBusy(true);
    setError(null);
    try {
      onOpen(await make());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <section className="rounded-lg border border-line p-4">
        <h2 className="text-sm font-semibold">Upload a PDF</h2>
        <p className="mt-1 text-xs text-ink-muted">Goes the way an upload goes: our own text extraction.</p>
        <input ref={file} type="file" accept="application/pdf,.pdf" className="hidden" aria-label="PDF to inspect"
          onChange={(e) => e.target.files?.[0] && start(() => debugApi.fromUpload(e.target.files![0]))} />
        <Button className="mt-3" size="sm" disabled={busy} onClick={() => file.current?.click()}>
          <FileUp aria-hidden /> Choose a PDF
        </Button>
      </section>

      <section className="rounded-lg border border-line p-4">
        <h2 className="text-sm font-semibold">Pick a corpus report</h2>
        <p className="mt-1 text-xs text-ink-muted">Goes the way a fetched report goes: the World Bank&apos;s own text.</p>
        <label className="mt-3 flex items-center gap-2 rounded-md border border-line px-2 py-1.5 text-sm">
          <Search className="size-4 text-ink-muted" aria-hidden />
          <span className="sr-only">Search the corpus</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Title, project or document id"
            className="w-full bg-transparent outline-none" />
        </label>
        <ul className="mt-2 max-h-40 overflow-y-auto text-sm">
          {reports.map((r) => (
            <li key={r.doc_id}>
              <button disabled={busy} onClick={() => start(() => debugApi.fromCorpus(r.doc_id))}
                className="w-full truncate rounded px-1.5 py-1 text-left hover:bg-subtle disabled:opacity-50"
                title={`${r.doc_id} · ${r.doc_type ?? ""}${r.has_pdf ? "" : " · no PDF"}`}>
                <span className="text-xs text-ink-muted">{shortType(r.doc_type)} · </span>{r.title ?? r.doc_id}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border border-line p-4">
        <h2 className="text-sm font-semibold">Earlier runs</h2>
        <p className="mt-1 text-xs text-ink-muted">Each run keeps its results, so two runs can be compared.</p>
        <ul className="mt-3 max-h-40 overflow-y-auto text-sm">
          {runs.length === 0 && <li className="text-xs text-ink-muted">None yet.</li>}
          {runs.map((r) => (
            <li key={r.run_id}>
              <button onClick={() => onOpen(r.run_id)}
                className={`w-full truncate rounded px-1.5 py-1 text-left hover:bg-subtle ${r.run_id === current ? "bg-brand-soft" : ""}`}>
                <span className="text-xs text-ink-muted">{r.created.slice(5, 16).replace("T", " ")} · {r.way} · </span>
                {r.title?.trim() || r.filename}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {error && <p role="alert" className="text-sm text-risk-high md:col-span-3">{error}</p>}
    </div>
  );
}

function shortType(t: string | null): string {
  if (!t) return "?";
  if (t.startsWith("Implementation Completion")) return "ICR";
  if (t.startsWith("Implementation Status")) return "ISR";
  return t;
}
