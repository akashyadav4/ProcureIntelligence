"use client";

import { AdminOnly } from "@/components/auth";
import { CoverageView } from "@/components/data/coverage-view";
import { WithData } from "@/components/data/shell";

export default function DataCoveragePage() {
  return <AdminOnly><WithData render={(d) => <CoverageView data={d} />} /></AdminOnly>;
}
