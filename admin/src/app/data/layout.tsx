import { DataShell } from "@/components/data/shell";
import { PageHeading } from "@/components/page-heading";

/** The admin Data area: every layer of the backend's data path, live (procintel.datasource, GET /data/overview).
 * Each page checks the admin role itself (like the Pipeline pages), so every segment renders. */
export default function DataLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full">
      <PageHeading />
      <DataShell>{children}</DataShell>
    </div>
  );
}
