"use client";

import { AdminOnly } from "@/components/auth";
import { ApiDocs } from "@/components/data/api-docs";

export default function DataApiPage() {
  return <AdminOnly><ApiDocs /></AdminOnly>;
}
