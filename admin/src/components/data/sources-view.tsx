"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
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
  const ready = data.sources.filter((s) => s.configured).length;
  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-base font-semibold">Sources</h2>
            <p className="mt-0.5 text-sm text-ink-muted">Where the serving tables can come from. Select a source to see its contract check below.</p>
          </div>
          <span className="rounded-full bg-subtle px-3 py-1 text-xs font-semibold text-ink-muted">{ready} of {data.sources.length} set up</span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <tr><th className="px-5 py-2.5">Source</th><th className="py-2.5 pr-4">Where</th><th className="py-2.5 pr-4">Contract check</th><th className="py-2.5 pr-4">Checked</th><th className="py-2.5 pr-5 text-right">Actions</th></tr>
            </thead>
            <tbody>
              {data.sources.map((s) => (
                <SourceRow key={s.name} s={s} syncs={data.syncs} now={Date.parse(data.generatedAt)} picked={s.name === source.name} onPick={() => setFocus(s.name)} refresh={refresh} />
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <ContractTable data={data} source={source} />
    </div>
  );
}

function SourceRow({ s, syncs, now, picked, onPick, refresh }: { s: DataSourceInfo; syncs: SyncRun[]; now: number; picked: boolean; onPick: () => void; refresh: () => void }) {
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

  const where: string = s.name === "local" ? `${s.store ?? ""} · ${s.path ?? ""}`
    : s.name === "parquet" ? (s.folder ?? "PROCINTEL_PARQUET_DIR not set")
    : s.name === "databricks" ? `${s.host ?? "PROCINTEL_DATABRICKS_HOST not set"}${s.schema ? ` · ${s.schema}` : ""}`
    : "";
  const counts = s.lastCheck?.counts;
  const extra = [
    lastDry && s.name !== "local" ? `Last dry run ${ago(lastDry.started_at)}: ${lastDry.status}${lastDry.error ? ` · ${lastDry.error}` : changes.length
      ? ` · would change ${changes.length} table${changes.length === 1 ? "" : "s"}: ${changes.slice(0, 4).map(([t, v]) => `${t} ${v.current ?? 0}→${v.incoming ?? 0}`).join(", ")}${changes.length > 4 ? " …" : ""}`
      : " · no row counts would change"}${dryOk ? " · apply is open for 10 minutes; it replaces the serving tables (the previous file is kept for rollback)." : ""}` : null,
    note,
  ].filter(Boolean);
  return (
    <>
      <tr onClick={onPick} className={`cursor-pointer border-b border-line align-top transition-colors ${picked ? "bg-brand-soft/50 shadow-[inset_3px_0_0_var(--brand)]" : "hover:bg-subtle/40"}`}>
        <td className="px-5 py-3">
          <button type="button" onClick={(e) => { e.stopPropagation(); onPick(); }} aria-pressed={picked} className="font-semibold hover:underline">{s.name}</button>
          {s.selected && <span className="ml-2 rounded bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-on-brand">in use</span>}
        </td>
        <td className="max-w-xs py-3 pr-4 text-xs text-ink-muted"><span className="block break-all" title={where}>{where || "–"}</span></td>
        <td className="py-3 pr-4">
          <StatusBadge status={checkStatus(s)} />
          <span className="mt-1 block text-xs text-ink-muted">{counts ? `${counts.pass} pass · ${counts.fail} fail · ${counts.known} known` : s.lastCheck?.error ?? (s.configured ? "Not checked yet" : "Not set up")}</span>
        </td>
        <td className="whitespace-nowrap py-3 pr-4 text-xs text-ink-muted">{s.lastCheck ? ago(s.lastCheck.checkedAt) : "–"}</td>
        <td className="py-3 pr-5">
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="outline" className="min-h-9 border-brand font-semibold text-brand hover:bg-brand-soft" disabled={busy || !s.configured}
                    onClick={(e) => { e.stopPropagation(); run(() => dataApi.check(s.name), "Checked."); }}>Check now</Button>
            {s.name !== "local" && (<>
              <Button size="sm" variant="outline" className="min-h-9 border-brand font-semibold text-brand hover:bg-brand-soft" disabled={busy || !s.configured}
                      onClick={(e) => { e.stopPropagation(); run(() => dataApi.sync(s.name, false), "Dry run queued: it shows what would change."); }}>Dry run</Button>
              <Button size="sm" className="min-h-9 font-semibold" disabled={busy || !dryOk}
                      title={dryOk ? "Copy these tables into the serving store" : "Run a passing dry run of this source first (valid 10 minutes)"}
                      onClick={(e) => { e.stopPropagation(); run(() => dataApi.sync(s.name, true), "Sync queued: check, copy, verify, swap."); }}>Apply sync</Button>
            </>)}
          </div>
        </td>
      </tr>
      {extra.length > 0 && (
        <tr className="border-b border-line bg-subtle/40"><td /><td colSpan={4} className="pb-3 pr-5 pt-1 text-xs text-ink-muted">{extra.join(" · ")}</td></tr>
      )}
    </>
  );
}

const ORDER: Record<string, number> = { fail: 0, known: 1, warn: 2, pass: 3 };

function ContractTable({ data, source }: { data: DataOverview; source: DataSourceInfo }) {
  const [q, setQ] = useState("");
  const [attention, setAttention] = useState(false);
  const results = source.lastCheck?.results ?? [];
  const byTable = new Map<string, CheckResult[]>();
  results.forEach((r) => byTable.set(r.table, [...(byTable.get(r.table) ?? []), r]));
  const worst = (t: string) => (byTable.get(t) ?? []).reduce<string>((w, r) => (ORDER[r.status] < ORDER[w] ? r.status : w), results.length ? "pass" : "unknown");
  const show = (s: string) => (s === "pass" ? "ok" : s === "known" ? "warn" : s);
  const needle = q.trim().toLowerCase();
  const rows = data.contract.tables.filter((t) => (!needle || t.name.toLowerCase().includes(needle) || t.topic.toLowerCase().includes(needle))
    && (!attention || ["fail", "known", "warn"].includes(worst(t.name))));
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-base font-semibold">Serving contract {data.contract.version}</h2>
          <p className="mt-0.5 text-sm text-ink-muted">{data.contract.tables.length} tables, checked on {source.name}. Required columns, keys and minimum row counts.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-48 items-center gap-2 rounded-md border border-field-line/60 bg-surface px-3 text-sm focus-within:border-brand">
            <span className="sr-only">Find a table</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a table" className="min-h-10 w-full bg-transparent outline-none" />
          </label>
          <button type="button" aria-pressed={attention} onClick={() => setAttention(!attention)}
            className={`min-h-10 rounded-md border px-3 text-xs font-semibold ${attention ? "border-brand bg-brand-soft text-brand-strong" : "border-line text-ink-muted hover:bg-subtle"}`}>Needs attention</button>
        </div>
      </header>
      <div className="max-h-[32rem] overflow-auto">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <tr><th className="px-5 py-2.5">Table</th><th className="py-2.5 pr-4">Topic</th><th className="py-2.5 pr-4">Key</th><th className="py-2.5 pr-4 text-right">Columns</th>
              <th className="py-2.5 pr-4 text-right">Rows served</th><th className="py-2.5 pr-4">Check</th><th className="py-2.5 pr-5">Notes</th></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="px-5 py-8 text-center text-ink-muted">No tables match.</td></tr>}
            {rows.map((t) => {
              const notes = (byTable.get(t.name) ?? []).filter((r) => r.status !== "pass");
              return (
                <tr key={t.name} className="border-b border-line align-top">
                  <td className="px-5 py-2.5 font-mono text-xs font-semibold" title={`${t.description} (built by ${t.builtBy})`}>{t.name}</td>
                  <td className="py-2.5 pr-4 text-xs text-ink-muted">{t.topic}</td>
                  <td className="py-2.5 pr-4 font-mono text-[11px]">{t.key.join(", ")}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums">{Object.keys(t.columns).length}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums">{data.serving.contractRows?.[t.name]?.toLocaleString() ?? "?"}</td>
                  <td className="py-2.5 pr-4"><StatusBadge status={show(worst(t.name))} label={worst(t.name)} /></td>
                  <td className="max-w-[26rem] py-2.5 pr-5 text-xs text-ink-muted">{notes.map((r) => `${r.check}: ${r.detail}`).join(" · ") || t.description}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
