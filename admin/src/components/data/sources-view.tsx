"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dataApi, type CheckResult, type DataOverview, type DataSourceInfo, type SyncRun } from "@/lib/api/data";
import { StatusBadge, ago } from "./status";

const DRY_RUN_VALID_MS = 10 * 60 * 1000;   // an apply needs a passing dry run of the same source this recent

function checkStatus(s: DataSourceInfo): string {
  if (!s.configured) return "off";
  const c = s.lastCheck;
  if (!c) return "unknown";
  if (!c.ok) return "fail";
  return c.counts && (c.counts.known || c.counts.warn) ? "warn" : "ok";
}

/** The data sources (where the backend's tables can come from) and the serving contract every source is checked against.
 * A sync is always a dry run first; the apply button opens only after a passing dry run of the same source. */
export function SourcesView({ data, refresh }: { data: DataOverview; refresh: () => void }) {
  const [focus, setFocus] = useState(data.selectedSource);
  const source = data.sources.find((s) => s.name === focus) ?? data.sources[0];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {data.sources.map((s) => (
          <SourceCard key={s.name} s={s} syncs={data.syncs} now={Date.parse(data.generatedAt)} picked={s.name === source.name} onPick={() => setFocus(s.name)} refresh={refresh} />
        ))}
      </div>
      <ContractTable data={data} source={source} />
    </div>
  );
}

function SourceCard({ s, syncs, now, picked, onPick, refresh }: { s: DataSourceInfo; syncs: SyncRun[]; now: number; picked: boolean; onPick: () => void; refresh: () => void }) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lastDry = syncs.find((r) => r.source === s.name && r.mode === "dry-run");
  const dryOk = !!lastDry && lastDry.status === "dry-run" && now - Date.parse(`${lastDry.started_at.replace(" ", "T")}Z`) < DRY_RUN_VALID_MS   // server time of this overview;
  const changes = lastDry?.tables ? Object.entries(lastDry.tables).filter(([, v]) => v.current !== v.incoming) : [];

  async function run(what: () => Promise<unknown>, done: string) {
    setBusy(true);
    setNote(null);
    try {
      await what();
      setNote(done);
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
      refresh();
    }
  }

  const settings: [string, string | null | undefined][] = s.name === "local" ? [["Store", s.store], ["File", s.path]]
    : s.name === "parquet" ? [["Folder", s.folder ?? "PROCINTEL_PARQUET_DIR not set"]]
    : s.name === "databricks" ? [["Host", s.host ?? "PROCINTEL_DATABRICKS_HOST not set"], ["Schema", s.schema ?? "PROCINTEL_DATABRICKS_SCHEMA not set"],
                                 ["Warehouse", s.warehouse ?? "first running"], ["Token", `${s.tokenVar}: ${s.tokenSet ? "set" : "not set"}`]]
    : [];
  return (
    <Card className={`gap-3 py-4 ${picked ? "ring-2 ring-brand-2" : ""}`} onClick={onPick}>
      <CardHeader className="px-4">
        <CardTitle className="flex items-center gap-2 text-sm">
          {s.name}
          {s.selected && <span className="rounded bg-brand px-1.5 text-[10px] font-normal text-on-brand">in use</span>}
          <StatusBadge className="ml-auto" status={checkStatus(s)} />
        </CardTitle>
        <CardDescription className="text-xs">
          {s.lastCheck?.counts ? `${s.lastCheck.counts.pass} pass · ${s.lastCheck.counts.fail} fail · ${s.lastCheck.counts.known} known · checked ${ago(s.lastCheck.checkedAt)}`
            : s.lastCheck?.error ?? (s.configured ? "not checked yet" : "not set up")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-4 text-xs">
        <dl className="space-y-1">
          {settings.map(([k, v]) => <div key={k} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2"><dt className="text-ink-muted">{k}</dt><dd className="min-w-0 break-all">{v}</dd></div>)}
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button size="xs" variant="outline" disabled={busy || !s.configured}
                  onClick={(e) => { e.stopPropagation(); run(() => dataApi.check(s.name), "checked"); }}>Check now</Button>
          {s.name !== "local" && (
            <>
              <Button size="xs" variant="outline" disabled={busy || !s.configured}
                      onClick={(e) => { e.stopPropagation(); run(() => dataApi.sync(s.name, false), "dry run queued: it shows what would change"); }}>
                Dry run sync
              </Button>
              <Button size="xs" disabled={busy || !dryOk}
                      title={dryOk ? "copy these tables into the serving store" : "run a passing dry run of this source first (valid 10 minutes)"}
                      onClick={(e) => { e.stopPropagation(); run(() => dataApi.sync(s.name, true), "sync queued: check, copy, verify, swap"); }}>
                Apply sync
              </Button>
            </>
          )}
        </div>
        {lastDry && s.name !== "local" && (
          <p className="text-ink-muted">
            Last dry run {ago(lastDry.started_at)}: <b className="text-foreground">{lastDry.status}</b>
            {lastDry.error ? ` · ${lastDry.error}` : changes.length
              ? ` · would change ${changes.length} table${changes.length === 1 ? "" : "s"}: ${changes.slice(0, 4).map(([t, v]) => `${t} ${v.current ?? 0}→${v.incoming ?? 0}`).join(", ")}${changes.length > 4 ? " …" : ""}`
              : " · no row counts would change"}
            {dryOk && " · apply is open for 10 minutes; it replaces the serving tables (the previous file is kept for rollback)."}
          </p>
        )}
        {note && <p className="text-ink-muted">{note}</p>}
      </CardContent>
    </Card>
  );
}

const ORDER: Record<string, number> = { fail: 0, known: 1, warn: 2, pass: 3 };

function ContractTable({ data, source }: { data: DataOverview; source: DataSourceInfo }) {
  const results = source.lastCheck?.results ?? [];
  const byTable = new Map<string, CheckResult[]>();
  results.forEach((r) => byTable.set(r.table, [...(byTable.get(r.table) ?? []), r]));
  const worst = (t: string) => (byTable.get(t) ?? []).reduce<string>((w, r) => (ORDER[r.status] < ORDER[w] ? r.status : w), results.length ? "pass" : "unknown");
  const show = (s: string) => (s === "pass" ? "ok" : s === "known" ? "warn" : s);
  return (
    <Card className="gap-3 py-4">
      <CardHeader className="px-4">
        <CardTitle className="text-sm">Serving contract {data.contract.version}: {data.contract.tables.length} tables, checked on {source.name}</CardTitle>
        <CardDescription className="text-xs">
          What every data source must provide: each table&apos;s columns and types, its key (unique, never blank), a minimum
          row count and the standard columns (source, dates, classification, row hash). Defined in contracts/serving/{data.contract.version}/.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-4">
        <div className="overflow-x-auto">
          <Table className="text-xs">
            <TableHeader>
              <TableRow><TableHead>Table</TableHead><TableHead>Topic</TableHead><TableHead>Key</TableHead><TableHead className="text-right">Columns</TableHead>
                <TableHead className="text-right">Rows served</TableHead><TableHead>Check</TableHead><TableHead>Notes</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {data.contract.tables.map((t) => {
                const notes = (byTable.get(t.name) ?? []).filter((r) => r.status !== "pass");
                return (
                  <TableRow key={t.name}>
                    <TableCell className="font-medium" title={`${t.description} (built by ${t.builtBy})`}>{t.name}</TableCell>
                    <TableCell className="text-ink-muted">{t.topic}</TableCell>
                    <TableCell className="font-mono text-[11px]">{t.key.join(", ")}</TableCell>
                    <TableCell className="text-right">{Object.keys(t.columns).length}</TableCell>
                    <TableCell className="text-right">{data.serving.contractRows?.[t.name]?.toLocaleString() ?? "?"}</TableCell>
                    <TableCell><StatusBadge status={show(worst(t.name))} label={worst(t.name)} /></TableCell>
                    <TableCell className="max-w-[28rem] whitespace-normal text-ink-muted">{notes.map((r) => `${r.check}: ${r.detail}`).join(" · ") || t.description}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
