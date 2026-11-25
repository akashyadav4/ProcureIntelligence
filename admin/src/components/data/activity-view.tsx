"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { DataOverview } from "@/lib/api/data";
import { StatusBadge, ago } from "./status";

const SYNC_HEALTH: Record<string, string> = { applied: "ok", "dry-run": "ok", running: "running", refused: "warn", failed: "fail" };

/** What ran: every sync with its steps, the last ingestion refresh step by step, and the job queue. Updates live. */
export function ActivityView({ data }: { data: DataOverview }) {
  return (
    <div className="space-y-6">
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-sm">Syncs</CardTitle>
          <CardDescription className="text-xs">Each run checks the source against the contract, copies the tables into a new copy of the serving store,
            verifies it and swaps it in. A refused or failed run changes nothing.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 px-4 text-xs">
          {!data.syncs.length && <p className="text-ink-muted">No sync has run yet. Start a dry run on the Sources page.</p>}
          {data.syncs.map((r) => (
            <div key={r.id} className="rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={SYNC_HEALTH[r.status] ?? "unknown"} label={r.status} />
                <b>{r.mode === "apply" ? "Sync" : "Dry run"} from {r.source}</b>
                <span className="text-ink-muted">contract {r.contract} · {ago(r.started_at)}</span>
                {r.contract_counts && <span className="ml-auto text-ink-muted">{r.contract_counts.pass} pass · {r.contract_counts.fail} fail · {r.contract_counts.known} known</span>}
              </div>
              <ol className="mt-2 flex flex-wrap gap-1.5">
                {r.steps.map((s) => (
                  <li key={s.step} className="rounded bg-subtle px-2 py-1" title={s.detail}>
                    <b>{s.step}</b> {s.seconds}s <span className="text-ink-muted">· {s.detail}</span>
                  </li>
                ))}
              </ol>
              {r.error && <p className="mt-2 text-risk-high">{r.error}</p>}
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="gap-3 py-4">
          <CardHeader className="px-4">
            <CardTitle className="flex items-center gap-2 text-sm">Last ingestion refresh
              {data.refresh && <StatusBadge className="ml-auto" status={data.refresh.status === "ok" ? "ok" : "fail"} label={data.refresh.status} />}
            </CardTitle>
            <CardDescription className="text-xs">
              {data.refresh ? `finished ${ago(data.refresh.finishedAt ?? data.refresh.startedAt)}; reads every upstream source and rebuilds what depends on it`
                : "no refresh recorded"}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-4">
            {data.refresh && <StepBars steps={data.refresh.steps} />}
            {data.refresh?.error && <p className="mt-2 text-xs text-risk-high">{data.refresh.error}</p>}
          </CardContent>
        </Card>
        <Card className="gap-3 py-4">
          <CardHeader className="px-4"><CardTitle className="text-sm">Job queue</CardTitle>
            <CardDescription className="text-xs">Background work runs one job at a time, so a sync never overlaps a refresh.</CardDescription></CardHeader>
          <CardContent className="px-4">
            <div className="overflow-x-auto">
              <Table className="text-xs">
                <TableHeader><TableRow><TableHead>Job</TableHead><TableHead>Status</TableHead><TableHead>Why</TableHead><TableHead>When</TableHead></TableRow></TableHeader>
                <TableBody>
                  {data.jobs.map((j) => (
                    <TableRow key={j.id}>
                      <TableCell className="font-medium">{j.kind}</TableCell>
                      <TableCell><StatusBadge status={j.status === "done" ? "ok" : j.status === "failed" ? "fail" : j.status === "running" ? "running" : "unknown"} label={j.status} /></TableCell>
                      <TableCell className="max-w-[16rem] truncate text-ink-muted" title={j.error ?? j.reason}>{j.error ?? j.reason}</TableCell>
                      <TableCell className="text-ink-muted">{ago(j.finished_at ?? j.started_at ?? j.created_at)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Each step of a run as a bar sized by its time, so the slow steps stand out. */
function StepBars({ steps }: { steps: { step: string; seconds: number }[] }) {
  const max = Math.max(...steps.map((s) => s.seconds), 1);
  return (
    <ul className="space-y-1 text-[11px]">
      {steps.map((s) => (
        <li key={s.step} className="grid grid-cols-[minmax(0,14rem)_1fr_3.5rem] items-center gap-2">
          <span className="truncate" title={s.step}>{s.step}</span>
          <span className="h-2 rounded-sm bg-brand-2" style={{ width: `${Math.max((s.seconds / max) * 100, 1)}%` }} aria-hidden />
          <span className="text-right tabular-nums text-ink-muted">{s.seconds}s</span>
        </li>
      ))}
    </ul>
  );
}
