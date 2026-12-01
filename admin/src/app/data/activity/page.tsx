"use client";

import { AdminOnly } from "@/components/auth";
import { ActivityView } from "@/components/data/activity-view";
import { WithData } from "@/components/data/shell";

export default function DataActivityPage() {
  return <AdminOnly><WithData render={(d) => <ActivityView data={d} />} /></AdminOnly>;
}
