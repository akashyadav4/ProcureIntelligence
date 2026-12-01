"use client";

import { AdminOnly } from "@/components/auth";
import { ModelView } from "@/components/data/model-view";

export default function DataModelPage() {
  return <AdminOnly><ModelView /></AdminOnly>;
}
