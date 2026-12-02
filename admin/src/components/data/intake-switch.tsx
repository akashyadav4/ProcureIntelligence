"use client";

import { useCallback, useEffect, useState } from "react";
import { Power } from "lucide-react";
import { Button } from "@/components/ui/button";
import { problemKind } from "@/lib/api/client";
import { dataApi, type IntakeState } from "@/lib/api/data";
import { cn } from "@/lib/utils";
import { ago } from "./status";

/** The intake switch (backend: procintel.core.intake). Off stops all data coming in: no source is read, no refresh or
 * sync runs, webhooks and uploads are refused; answers from the stored data keep working. Switching off takes a second
 * click (and an optional reason); switching on resumes every source where it stopped. Polls its own state. */
export function IntakeSwitch({ className }: { className?: string }) {
  const [s, setS] = useState<IntakeState | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // an unreachable backend or an empty install is already said by the page around the switch: only another failure is shown here
  const load = useCallback(() => dataApi.intake().then((x) => { setS(x); setError(null); }).catch((e) => setError(problemKind(e) === "other" ? (e as Error).message : null)), []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(() => { if (!document.hidden) load(); }, 5000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load]);

  async function change(on: boolean) {
    setBusy(true);
    try {
      setS(await dataApi.setIntake(on, on ? undefined : reason));
      setConfirming(false);
      setReason("");
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!s) return error ? <p className={cn("text-xs text-risk-high", className)}>{error}</p> : null;
  return (
    <section className={cn("rounded-xl border px-4 py-3 text-sm", s.on ? "border-line bg-surface" : "border-risk-high bg-risk-high-soft", className)}
             aria-live="polite">
      <div className="flex flex-wrap items-center gap-3">
        <Power className={cn("size-4", s.on ? "text-risk-low" : "text-risk-high")} aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold">{s.on ? "Data intake is on" : "Data intake is OFF"}</p>
          <p className="text-xs text-ink-muted">
            {s.on
              ? "Sources are read on their schedule; webhooks, uploads, the refresh and syncs are accepted."
              : <>Nothing comes in: no source is read, no refresh or sync runs, webhooks and uploads are refused.
                  Switched off{s.by ? ` by ${s.by}` : ""} {ago(s.at)}{s.reason ? ` · ${s.reason}` : ""}.
                  {s.held.length > 0 && ` ${s.held.length} job${s.held.length === 1 ? "" : "s"} held: ${s.held.map((j) => j.kind).join(", ")}.`}</>}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {s.on && !confirming && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirming(true)}>Switch intake off</Button>
          )}
          {s.on && confirming && (
            <>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" maxLength={300}
                     className="h-8 w-56 rounded-md border border-line bg-surface px-2 text-xs" aria-label="Reason for switching intake off" />
              <Button size="sm" variant="destructive" disabled={busy} onClick={() => change(false)}>Stop all intake</Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>
            </>
          )}
          {!s.on && <Button size="sm" disabled={busy} onClick={() => change(true)}>Switch intake on</Button>}
        </div>
      </div>
      {error && <p className="mt-2 text-xs text-risk-high">{error}</p>}
    </section>
  );
}
