"use client";

import { CircleAlert } from "lucide-react";
import { NO_DATA, UNREACHABLE } from "@/lib/api/client";
import { useData } from "@/components/data/shell";
import { cn } from "@/lib/utils";
import { EmptyState } from "./empty-card";

/** What a failed request shows. An empty install (no data yet) is not a failure: it gets the empty card, once (the Data area says it in its
 * own banner). A backend that cannot be reached, or any other error, is a red alert. */
export function ProblemNote({ message, className }: { message: string; className?: string }) {
  const { error } = useData();
  if (message === NO_DATA) {
    if (error === NO_DATA) return null;   // the banner above this page already says so
    return (
      <EmptyState title="No data has been built yet" action={{ href: "/pipeline", label: "Go to Connectors" }} className={className}>
        Switch data intake on to build it from the World Bank sources.
      </EmptyState>
    );
  }
  if (error === message) return null;
  return (
    <div role="alert" className={cn("flex items-start gap-3 rounded-xl border border-risk-high/40 bg-risk-high-soft p-4 text-sm text-risk-high", className)}>
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        {message === UNREACHABLE && <p className="font-semibold">Can&apos;t reach the backend</p>}
        <p>{message === UNREACHABLE ? message.replace(/^Unable to reach the backend\. /, "") : message}</p>
      </div>
    </div>
  );
}
