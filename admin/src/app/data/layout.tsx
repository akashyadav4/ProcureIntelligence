import { DataShell } from "@/components/data/shell";

/** The admin Data area: every layer of the backend's data path, live (procintel.datasource, GET /data/overview).
 * Each page checks the admin role itself (like the Pipeline pages), so every segment renders. */
export default function DataLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full">
      <h1 className="text-2xl font-semibold tracking-tight">Data layer</h1>
      <p className="mt-2 mb-4 max-w-3xl text-ink-muted">
        Where the backend&apos;s data comes from and how it flows: upstream sources, ingestion, the data sources, the
        serving contract they are checked against, the sync and the serving store the API reads. Updates live.
      </p>
      <DataShell>{children}</DataShell>
    </div>
  );
}
