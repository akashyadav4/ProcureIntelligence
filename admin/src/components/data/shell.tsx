"use client";

import { createContext, useContext } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth";
import type { DataOverview } from "@/lib/api/data";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-card";
import { POLL_MS, useOverview } from "./use-overview";


type Ctx = { data: DataOverview | null; error: string | null; refresh: () => void };
const DataCtx = createContext<Ctx>({ data: null, error: null, refresh: () => {} });

// What the status dot says: a backend that answered "no data available" is answering; only an unreachable one is not.
const STATUS = {
  "no-data": { dot: "bg-ink-muted", text: "no data available" },
  unreachable: { dot: "bg-risk-high", text: "backend not answering" },
  other: { dot: "bg-risk-high", text: "backend error" },
} as const;
export const useData = () => useContext(DataCtx);

/** The admin Data area: one live connection to the backend's data layer, shared by every tab. The pages always render
 * (each checks the role itself, like the Pipeline pages), so Next can validate every segment; only an admin's browser
 * polls the backend and sees the tabs. */
export function DataShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const path = usePathname();
  const admin = user?.role === "admin";
  const { data, error, errorKind, updatedAt, refresh } = useOverview(admin);
  const status = STATUS[errorKind];
  return (
    <DataCtx.Provider value={{ data, error, refresh }}>
      {admin && !(error && errorKind === "no-data") && (
        <p className="-mt-3 mb-1 flex items-center justify-end gap-1.5 text-xs text-ink-muted" title={`refreshes every ${POLL_MS / 1000} s while this page is open`}>
          <span className={cn("size-2 rounded-full", error ? status.dot : "animate-pulse bg-risk-low")} aria-hidden />
          {error ? status.text : updatedAt ? `live · ${updatedAt.toLocaleTimeString()}` : "connecting…"}
        </p>
      )}
      {admin && error && (errorKind === "no-data"
        ? (path === "/data"
          ? <EmptyState title="No data has been built yet" className="mt-3">
              The flow fills in as the data is built from the World Bank sources.
            </EmptyState>
          : <EmptyState title="Data intake is off, or no data has been built yet" action={{ href: "/pipeline", label: "Go to Connectors" }} className="mt-3">
              Switch data intake on (Pipeline, Connectors) to build the data from the World Bank sources. The pages below fill in as it arrives.
            </EmptyState>)
        : <p role="alert" className="mt-3 rounded-xl border border-risk-high/40 bg-risk-high-soft p-4 text-sm text-risk-high">{error}</p>)}
      <div className="mt-2">{children}</div>
    </DataCtx.Provider>
  );
}

/** A tab's body once the first overview has arrived. */
export function WithData({ render }: { render: (d: DataOverview, refresh: () => void) => React.ReactNode }) {
  const { data, error, refresh } = useData();
  if (!data) return error ? null : <p className="text-sm text-ink-muted">Loading the data layer…</p>;   // an error is already shown above
  return <>{render(data, refresh)}</>;
}
