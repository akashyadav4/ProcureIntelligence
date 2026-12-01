"use client";

import { AdminOnly } from "@/components/auth";
import { WithData } from "@/components/data/shell";
import { SourcesView } from "@/components/data/sources-view";

export default function DataSourcesPage() {
  return <AdminOnly><WithData render={(d, refresh) => <SourcesView data={d} refresh={refresh} />} /></AdminOnly>;
}
