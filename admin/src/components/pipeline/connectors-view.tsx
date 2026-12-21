"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import type { Connector, ConnectorSettings, ConnectorsResponse, McpOverview, McpToolsOverview } from "@/lib/api/types";
import { IntakeSwitch } from "@/components/data/intake-switch";
import { relative, when } from "./when";
import { ProblemNote } from "@/components/ui/empty-state";

/** Each source: how it reaches us (mode), what the next read asks for (cursor), the last success and last error, and
 * when it is read next (later after failures: it backs off). A read can be queued now. */
export function ConnectorsView() {
  const [data, setData] = useState<ConnectorsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const load = useCallback(() => api.connectors().then(setData).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    load();
  }, [load]);

  async function readNow(types?: string) {
    try {
      const r = await api.detectNow(types);
      setNote(r.queued ? `Read of ${types ?? "every source"} queued; it runs when the app is idle.` : r.note);
    } catch (e) {
      setNote((e as Error).message);
    }
  }

  if (error) return <ProblemNote message={error} />;
  if (!data) return <p className="text-sm text-ink-muted">Loading…</p>;
  const failing = data.connectors.filter((c) => c.failures > 0).length;
  const off = data.connectors.filter((c) => !c.settings.enabled).length;
  const healthy = data.connectors.filter((c) => c.failures === 0 && c.lastRead && c.settings.enabled).length;
  const tiles: [string, number, string, string][] = [
    ["Sources", data.connectors.length, "read on their own interval", "text-foreground"],
    ["Healthy", healthy, "last read succeeded", "text-risk-low"],
    ["Failing", failing, failing ? "backing off" : "none", failing ? "text-risk-high" : "text-foreground"],
    ["Switched off", off, "not read", "text-foreground"],
  ];
  return (
    <div className="space-y-4">
      <IntakeSwitch />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([k, n, sub, tone]) => (
          <div key={k} className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{k}</p>
            <p className={`mt-1 text-3xl font-semibold tabular-nums ${tone}`}>{n}</p>
            <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="min-h-10 rounded-md bg-brand px-4 text-sm font-semibold text-on-brand transition-colors hover:opacity-90" onClick={() => readNow()}>Read every source now</button>
        {note && <span role="status" className="text-xs text-ink-muted">{note}</span>}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {data.connectors.map((c) => <ConnectorCard key={c.name} c={c} onRead={() => readNow(c.name)} onSaved={setData} />)}
      </div>
      <p className="text-xs text-ink-muted">
        A failing source backs off (its interval doubles per failure, up to {data.backoffCap}) and does not stop the others. Credentials stay in the environment.
      </p>
    </div>
  );
}

function ConnectorCard({ c, onRead, onSaved }: { c: Connector; onRead: () => void; onSaved: (d: ConnectorsResponse) => void }) {
  const failing = c.failures > 0;
  return (
    <article className={`flex flex-col rounded-xl border bg-surface p-5 text-sm ${failing ? "border-risk-high" : "border-line"}`}>
      <header className="mb-1 flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold">{c.name}</h3>
        <span className="rounded-full bg-subtle px-2 py-0.5 text-xs font-medium text-ink-muted">{c.mode}</span>
        <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold ${failing ? "bg-risk-high-soft text-risk-high" : c.lastRead ? "bg-risk-low-soft text-risk-low" : "bg-subtle text-ink-muted"}`}>
          {failing ? `Failing (${c.failures} in a row)` : c.lastRead ? "OK" : "Not yet read"}
        </span>
      </header>
      <p className="mb-4 text-[13px] text-ink-muted">{c.source}</p>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px] [&_dd]:break-words">
        <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Interval</dt><dd>Every {c.every}</dd></div>
        <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Next read</dt><dd>{!c.nextRead ? "Next detection run" : c.due
          ? "Due: runs when the app is idle"
          : `${relative(c.nextRead)}`}</dd></div>
        <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Last success</dt>
          <dd>{c.lastSuccess ? <>{c.lastSuccess.items.toLocaleString()} items · {c.lastSuccess.events} change{c.lastSuccess.events === 1 ? "" : "s"}<span className="block text-xs text-ink-muted" title={c.lastSuccess.note ?? undefined}>{when(c.lastSuccess.at)}</span></> : "None yet"}</dd></div>
        <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Last error</dt>
          <dd className={c.lastError ? "text-risk-high" : "text-ink-muted"}>{c.lastError ? <>{c.lastError.message}<span className="block text-xs">{when(c.lastError.at)}</span></> : "None"}</dd></div>
      </dl>
      <details className="mb-3 mt-3 text-[13px]">
        <summary className="inline-flex min-h-8 cursor-pointer items-center text-ink-muted before:mr-1.5 before:text-[10px] before:content-['▶'] hover:text-foreground">Cursor</summary>
        <p className="mt-1 break-words">{c.cursor}</p>
      </details>
      {c.mcp && <McpSection m={c.mcp} />}
      {c.mcpTools && <McpToolsSection m={c.mcpTools} />}
      {c.settings.mode === "push" && (
        <p className="mt-2 text-xs">
          Push: the source posts to <span className="font-mono">{c.push.path}</span>, signed with{" "}
          <span className="font-mono">{c.push.secretVar}</span>{" "}
          {c.push.secretSet ? <span className="text-risk-low">(secret set)</span> : <span className="text-risk-high">(secret not set: pushes are refused)</span>}.
          Still read once a day to catch lost pushes.
        </p>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <button className="min-h-9 rounded-md border border-brand px-3 text-sm font-semibold text-brand transition-colors hover:bg-brand-soft" onClick={onRead}>Read now</button>
        <SettingsEditor c={c} onSaved={onSaved} />
      </div>
    </article>
  );
}

// What intake did with a document, in words (procintel.intake.store statuses)
const MCP_STATUS: Record<string, string> = {
  added: "added to the evidence", kept: "kept and linked", awaiting_approval: "waiting for an admin",
  needs_review: "needs review", duplicate: "already held", failed: "failed", skipped: "skipped", removed: "removed",
};

/** The MCP source: the servers it reads (data/mcp_sources.json) and the latest documents taken in from them. */
function McpSection({ m }: { m: McpOverview }) {
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
      {m.error && <p className="text-risk-high">Configuration: {m.error}</p>}
      <p className="text-ink-muted">
        Servers: {m.servers.length === 0 ? "none configured (data/mcp_sources.json)" : m.servers.map((s) => (
          <span key={s.name} className="mr-2 inline-block">
            <span className="font-medium text-foreground">{s.name}</span> ({s.kind}, {s.where}{s.trusted ? ", trusted" : ""})
          </span>
        ))}
      </p>
      {m.servers.filter((s) => s.subscribe).map((s) => (
        <p key={s.name} className={s.listen?.state === "reconnecting" ? "text-risk-high" : "text-ink-muted"}>
          {s.name} live: {!s.listen ? "starting" : s.listen.state === "listening"
            ? `listening since ${when(s.listen.since)}; ${s.listen.changes} change${s.listen.changes === 1 ? "" : "s"} reported${s.listen.lastChange ? `, last ${when(s.listen.lastChange)}` : ""} (each read at once)`
            : `${s.listen.state}${s.listen.error ? `: ${s.listen.error}` : ""}`}
        </p>
      ))}
      <p className="text-ink-muted">Only resources are read, never tools. Completion reports from a server that is not trusted wait for an admin.</p>
      {m.documents.length > 0 && (
        <ul className="space-y-1">
          {m.documents.map((d) => (
            <li key={d.server + d.uri} className="flex flex-wrap items-baseline gap-x-2">
              <span className="min-w-0 truncate font-medium" title={d.uri}>{d.title}</span>
              <span className={d.status === "failed" ? "text-risk-high" : "text-ink-muted"}>{MCP_STATUS[d.status] ?? d.status}</span>
              <span className="text-ink-muted">· {when(d.takenAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The MCP tools source: each tool called (with fixed arguments) and what its rows become, and the latest records. */
function McpToolsSection({ m }: { m: McpToolsOverview }) {
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
      {m.error && <p className="text-risk-high">Configuration: {m.error}</p>}
      <p className="text-ink-muted">
        Tools: {m.tools.length === 0 ? "none configured (data/mcp_sources.json)" : m.tools.map((t) => (
          <span key={t.server + t.tool} className="mr-2 inline-block">
            <span className="font-medium text-foreground">{t.server}.{t.tool}</span> → {t.as === "ContractAward" ? "contract awards" : "records kept"} ({t.records})
          </span>
        ))}
      </p>
      <p className="text-ink-muted">Only the tools named here are called, with fixed arguments; a tool the server marks as not read-only is refused.</p>
      {m.records.length > 0 && (
        <ul className="space-y-1">
          {m.records.map((r, i) => (
            <li key={i} className="flex flex-wrap items-baseline gap-x-2">
              <span className="min-w-0 truncate font-medium">{r.title}</span>
              <span className="text-ink-muted">{r.tool} · {when(r.takenAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Mode, interval and on/off for one source, saved to the data folder (procintel.pipeline.connector_config). */
function SettingsEditor({ c, onSaved }: { c: Connector; onSaved: (d: ConnectorsResponse) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ConnectorSettings>(c.settings);
  const [error, setError] = useState<string | null>(null);
  async function save(change: Partial<ConnectorSettings>) {
    const r = await api.saveConnector(c.name, change).catch((e) => ({ error: (e as Error).message }));
    if ("error" in r) return setError(r.error);
    setError(null);
    setOpen(false);
    onSaved(r);
  }
  if (!open) {
    return (
      <button className="min-h-9 text-sm font-semibold text-brand hover:underline" onClick={() => (setDraft(c.settings), setOpen(true))}>
        settings{c.customised ? " (changed)" : ""}{c.settings.enabled ? "" : " · off"}
      </button>
    );
  }
  return (
    <div className="flex w-full flex-wrap items-center gap-3 rounded-lg bg-subtle p-3 text-xs">
      <label className="flex items-center gap-2 font-semibold">Mode
        <select className="min-h-9 rounded-md border border-field-line/60 bg-surface px-2 font-normal" value={draft.mode}
          onChange={(e) => setDraft({ ...draft, mode: e.target.value as ConnectorSettings["mode"] })}>
          <option value="poll">poll</option>
          {!c.mcp && !c.mcpTools && <option value="push">push (webhook)</option>}
        </select>
      </label>
      {draft.mode === "poll" && (
        <label className="flex items-center gap-2 font-semibold">Every
          <input type="number" min={0.25} step={0.25} className="min-h-9 w-20 rounded-md border border-field-line/60 bg-surface px-2 text-right font-normal"
            value={draft.everyHours} onChange={(e) => setDraft({ ...draft, everyHours: Number(e.target.value) })} /> hours
        </label>
      )}
      <label className="flex items-center gap-2 font-semibold">On
        <button type="button" role="switch" aria-checked={draft.enabled} onClick={() => setDraft({ ...draft, enabled: !draft.enabled })}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${draft.enabled ? "bg-brand" : "bg-field-line/50"}`}>
          <span className={`size-5 rounded-full bg-white shadow transition-transform ${draft.enabled ? "translate-x-[1.375rem]" : "translate-x-0.5"}`} />
        </button>
      </label>
      <button className="min-h-9 rounded-md bg-brand px-4 font-semibold text-on-brand" onClick={() => save(draft)}>Save</button>
      {c.customised && <button className="font-semibold text-brand hover:underline" onClick={() => save(c.defaults)}>Reset to defaults</button>}
      <button className="text-ink-muted hover:underline" onClick={() => setOpen(false)}>Cancel</button>
      {error && <span className="text-risk-high">{error}</span>}
    </div>
  );
}
