"use client";

import { AdminOnly } from "@/components/auth";
import { TargetView } from "@/components/data/target-view";

export default function DataTargetPage() {
  return <AdminOnly><TargetView /></AdminOnly>;
}
