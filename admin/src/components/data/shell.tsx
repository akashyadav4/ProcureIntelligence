"use client";

import { createContext, useContext } from "react";
import { useAuth } from "@/components/auth";
import type { DataOverview } from "@/lib/api/data";
import { cn } from "@/lib/utils";
import { IntakeSwitch } from "./intake-switch";
import { POLL_MS, useOverview } from "./use-overview";


type Ctx = { data: DataOverview | null; error: string | null; refresh: () => void };
const DataCtx = createContext<Ctx>({ data: null, error: null, refresh: () => {} });

// What the status dot says: a backend that answered "no data yet" is answering; only an unreachable one is not.
const STATUS = {
  "no-data": { dot: "bg-ink-muted", text: "no data yet" },
  unreachable: { dot: "bg-risk-high", text: "backend not answering" },
  other: { dot: "bg-risk-high", text: "backend error" },
} as const;
export const useData = () => useContext(DataCtx);

/** The admin Data area: one live connection to the backend's data layer, shared by every tab. The pages always render
 * (each checks the role itself, like the Pipeline pages), so Next can validate every segment; only an admin's browser
 * polls the backend and sees the tabs. */
export function DataShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const admin = user?.role === "admin";
  const { data, error, errorKind, updatedAt, refresh } = useOverview(admin);
  const status = STATUS[errorKind];
  return (
    <DataCtx.Provider value={{ data, error, refresh }}>
      {admin && <IntakeSwitch className="mb-4" />}
      {admin && (
        <p className="mb-2 flex items-center justify-end gap-1.5 text-xs text-ink-muted" title={`refreshes every ${POLL_MS / 1000} s while this page is open`}>
          <span className={cn("size-2 rounded-full", error ? status.dot : "animate-pulse bg-risk-low")} aria-hidden />
          {error ? status.text : updatedAt ? `live · ${updatedAt.toLocaleTimeString()}` : "connecting…"}
        </p>
      )}
      {admin && error && <p className={cn("mt-3 text-sm", errorKind === "no-data" ? "text-ink-muted" : "text-risk-high")}>{error}</p>}
      <div className="mt-4">{children}</div>
    </DataCtx.Provider>
  );
}

/** A tab's body once the first overview has arrived. */
export function WithData({ render }: { render: (d: DataOverview, refresh: () => void) => React.ReactNode }) {
  const { data, error, refresh } = useData();
  if (!data) return error ? null : <p className="text-sm text-ink-muted">Loading the data layer…</p>;   // an error is already shown above
  return <>{render(data, refresh)}</>;
}
