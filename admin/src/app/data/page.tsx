"use client";

import { AdminOnly } from "@/components/auth";
import { FlowView } from "@/components/data/flow-view";
import { WithData } from "@/components/data/shell";

export default function DataFlowPage() {
  return <AdminOnly><WithData render={(d) => <FlowView data={d} />} /></AdminOnly>;
}
