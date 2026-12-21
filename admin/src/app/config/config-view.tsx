"use client";

import { useEffect, useMemo, useState } from "react";
import { useSelectedLayoutSegment } from "next/navigation";
import { api } from "@/lib/api/client";
import type { CompareResponse, ConfigProfile, ConfigSetting, RetrievalMetrics } from "@/lib/api/types";
import { FeedbackReview } from "@/components/evaluation/feedback-review";
import { Jobs } from "./jobs-panel";
import { JobsList } from "./jobs-list";
import { ModelAccess, type ModelTab } from "./model-access";
import { Info } from "lucide-react";
import Link from "next/link";
import { Prompts } from "./prompts-panel";
import { Users } from "./users-panel";

type Draft = Record<string, string>;

const show = (v: string | number) => (v === "" ? "(not set)" : String(v));

// Hidden 2026-10-28, not removed: the prompt texts, saved profiles, job queue and pages that Evaluation and Pipeline already
// have are for engineers, not for the people this is shown to. Set to true to bring them back.
const SHOW_ADVANCED = false;

export function ConfigView() {
  const [settings, setSettings] = useState<ConfigSetting[] | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [comparison, setComparison] = useState<CompareResponse | null>(null);
  const section = useSelectedLayoutSegment() ?? "accounts";   // the sidebar picks the section: /config is Accounts, /config/models is Models and so on
  const [bgTab, setBgTab] = useState<"jobs" | "settings">("jobs");   // Background work: recent jobs, or its settings
  const [modelTab, setModelTab] = useState<ModelTab>("roles");   // Models: roles (with their settings), source, keys, profiles
  const [open, setOpen] = useState<Record<string, boolean>>({});   // settings whose technical detail is shown

  useEffect(() => {
    api.config().then((r) => setSettings(r.settings)).catch((e: Error) => setStatus(e.message));
  }, []);

  const groups = useMemo(() => {
    const by = new Map<string, ConfigSetting[]>();
    for (const s of settings ?? []) by.set(s.group, [...(by.get(s.group) ?? []), s]);
    return [...by.entries()];
  }, [settings]);

  const changed = Object.keys(draft).filter((k) => draft[k] !== String(settings?.find((s) => s.key === k)?.value ?? ""));

  async function check() {
    setBusy(true);
    setStatus("Measuring search quality with the current and the changed settings…");
    try {
      setComparison(await api.compare(Object.fromEntries(changed.map((k) => [k, draft[k]]))));
      setStatus(null);
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function apply(save: boolean) {
    setBusy(true);
    setStatus(null);
    try {
      const values = Object.fromEntries(changed.map((k) => [k, draft[k]]));
      const r = await api.updateConfig({ values, save });
      if ("errors" in r) {
        setErrors(r.errors);
        setStatus("Nothing was changed: fix the highlighted settings.");
      } else {
        setSettings(r.settings);
        setDraft({});
        setErrors({});
        setComparison(null);
        setStatus(save ? "Applied and saved." : "Applied. Not saved: the backend returns to the saved values after a restart.");
      }
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!settings) return <p className="text-sm text-ink-muted">{status ?? "Loading settings…"}</p>;

  // Sections down the left, as in Vercel's settings: accounts first, then each group of backend settings.
  const sections = [{ id: "accounts", label: "Accounts" }, ...groups.map(([g]) => ({ id: slug(g), label: g })),
    ...(SHOW_ADVANCED ? [{ id: "advanced", label: "Advanced" }] : [])];
  const current = sections.some((x) => x.id === section) ? section : sections[0].id;

  /** Put every editable setting of a section back to its default, as unsaved edits (nothing is written until Save). */
  function resetToDefaults(items: ConfigSetting[]) {
    setDraft((d) => {
      const next = { ...d };
      for (const x of items) {
        if (!x.editable) continue;
        const def = String(x.default ?? "");
        if (def !== String(x.value)) next[x.key] = def; else delete next[x.key];
      }
      return next;
    });
    setErrors({});
  }

  return (
    <div className="w-full">
      <div className="min-w-0 space-y-6">
        {status && <p className="text-sm text-ink-muted">{status}</p>}
        {current === "accounts" && <Users />}
        {current === "advanced" && (
          <div className="space-y-8">
            <Jobs />
            <p className="text-sm">Sources, change events and rules have their own pages: <Link className="underline" href="/pipeline">connectors</Link>,{" "}
              <Link className="underline" href="/pipeline/events">event log</Link>, <Link className="underline" href="/pipeline/rules">rules</Link>.</p>
            <FeedbackReview />
            <Prompts />
            <Profiles disabled={busy} onApplied={(x) => (setSettings(x), setDraft({}), setErrors({}), setComparison(null))} onStatus={setStatus} />
          </div>
        )}
        {groups.filter(([g]) => slug(g) === current).map(([group, allItems]) => {
          // Models: the gateway settings sit under "Source and gateway", every other model setting under "Model roles"
          const items = slug(group) !== "models" ? allItems   // the source switch (above) replaces the model_source row
            : allItems.filter((x) => x.key !== "model_source" && x.key.startsWith("gateway_") === (modelTab === "source"));
          const pending = items.filter((x) => changed.includes(x.key));
          const tabbed = slug(group) === "background-work";   // the job list is long: its settings get their own tab
          const showItems = (!tabbed || bgTab === "settings") && (slug(group) !== "models" || modelTab === "roles" || modelTab === "source");   // the Keys and Profiles tabs have their own panels
          return (
            <div key={group} className="space-y-6">
              <h2 className="sr-only">{group}</h2>
              {tabbed && (
                <div role="tablist" aria-label={group} className="flex gap-1 overflow-x-auto tabs-scroll border-b border-line">
                  {([["jobs", "Recent jobs"], ["settings", `Settings (${items.length})`]] as const).map(([id, text]) => (
                    <button key={id} type="button" role="tab" aria-selected={bgTab === id} onClick={() => setBgTab(id)}
                      className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm ${bgTab === id ? "border-brand-2 font-medium" : "border-transparent text-ink-muted hover:text-foreground"}`}>
                      {text}{id === "settings" && pending.length > 0 ? " · unsaved" : ""}
                    </button>
                  ))}
                </div>
              )}
              {tabbed && bgTab === "jobs" && <JobsList />}
              {slug(group) === "models" && <ModelAccess settings={settings ?? []} onSettings={(s) => (setSettings(s), setDraft({}), setErrors({}))} tab={modelTab} onTab={setModelTab} />}
              {showItems && items.length > 0 && (
                <section className="cf-card divide-y divide-line">
                  {items.map((x) => {
                    const value = draft[x.key] ?? String(x.value);
                    const err = errors[x.key];
                    const dirty = changed.includes(x.key);
                    return (
                      <div key={x.key} className="grid gap-x-8 gap-y-3 p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <label htmlFor={`cfg-${x.key}`} className="font-semibold">{x.label}</label>
                            {dirty && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-strong">Changed</span>}
                            {x.detail && x.detail !== x.note && (
                              <button type="button" aria-label={`Technical detail: ${x.label}`} aria-expanded={!!open[x.key]}
                                onClick={() => setOpen((o) => ({ ...o, [x.key]: !o[x.key] }))}
                                className={`rounded p-0.5 transition-colors hover:text-brand ${open[x.key] ? "text-brand" : "text-ink-muted"}`}>
                                <Info size={15} aria-hidden />
                              </button>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-ink-muted">{x.note}</p>
                          {open[x.key] && <p className="mt-2 border-l-2 border-line pl-3 font-mono text-xs text-ink-muted">{x.detail}</p>}
                        </div>
                        <div className="space-y-2">
                          <input id={`cfg-${x.key}`} className={`h-11 w-full rounded-md border bg-surface px-3 font-mono text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:bg-subtle disabled:text-ink-muted ${dirty ? "ring-2 ring-brand/25" : ""}`}
                            value={value} disabled={!x.editable || busy} placeholder="(not set)" aria-invalid={err ? true : undefined}
                            inputMode={x.type === "int" || x.type === "float" ? "decimal" : undefined}
                            onChange={(e) => setDraft((d) => ({ ...d, [x.key]: e.target.value }))} />
                          {err && <p className="text-sm text-risk-high">{err}</p>}
                          <p className="text-xs text-ink-muted">
                            {x.editable ? <>Default <span className="font-mono">{show(x.default)}</span></> : "Set in the environment; read-only here."}
                            {x.min !== null && x.max !== null && <> · {x.min}–{x.max}</>}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}
              {showItems && items.length > 0 && (changed.length > 0 || comparison) && (
                <section className="sticky bottom-4 z-20 space-y-3 rounded-xl border border-line bg-surface p-4 shadow-[0_8px_24px_rgba(0,0,0,0.12)]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm"><b>{changed.length} unsaved change{changed.length === 1 ? "" : "s"}.</b> <span className="text-ink-muted">Applies to the next request.</span></p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="min-h-10 rounded-md border border-brand px-4 text-sm font-semibold text-brand hover:bg-brand-soft disabled:opacity-50" disabled={busy} onClick={() => resetToDefaults(items)}>Reset to defaults</button>
                      <button type="button" className="min-h-10 rounded-md border border-brand px-4 text-sm font-semibold text-brand hover:bg-brand-soft disabled:opacity-50" disabled={busy || !changed.length} onClick={() => (setDraft({}), setErrors({}), setComparison(null))}>Discard</button>
                      <button type="button" className="min-h-10 rounded-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50" disabled={busy || !changed.length} onClick={() => apply(true)}>Save changes</button>
                    </div>
                  </div>
                  {changed.length > 0 && (
                    <p className="text-xs text-ink-muted">
                      Validate before saving:{" "}
                      <button type="button" className="font-semibold text-brand hover:underline disabled:opacity-50" disabled={busy} onClick={check}>Check search quality</button>
                      {" · "}
                      <button type="button" className="font-semibold text-brand hover:underline disabled:opacity-50" disabled={busy} onClick={() => apply(false)}>Apply temporarily</button>
                      {" "}(until the next restart).
                    </p>
                  )}
                  {comparison && <Comparison c={comparison} />}
                </section>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const slug = (g: string) => g.toLowerCase().replace(/[^a-z0-9]+/g, "-");

const METRICS: [keyof RetrievalMetrics, string][] = [
  ["hybrid_p5", "Hybrid precision@5"],
  ["hybrid_r10", "Hybrid recall@10"],
  ["bm25_p5", "Keyword precision@5"],
  ["bm25_r10", "Keyword recall@10"],
];

function Comparison({ c }: { c: CompareResponse }) {
  return (
    <div className="w-full text-sm">
      <table className="w-full tabular-nums">
        <thead className="text-left text-xs text-ink-muted">
          <tr>
            <th className="font-normal">Search quality ({c.before.questions} evaluation questions)</th>
            <th className="font-normal">now</th>
            <th className="font-normal">with the changes</th>
          </tr>
        </thead>
        <tbody>
          {METRICS.map(([k, label]) => {
            const d = c.after[k] - c.before[k];
            return (
              <tr key={k}>
                <td>{label}</td>
                <td>{c.before[k].toFixed(2)}</td>
                <td className={d > 0.005 ? "text-risk-low" : d < -0.005 ? "text-risk-high" : ""}>
                  {c.after[k].toFixed(2)} {Math.abs(d) > 0.005 && `(${d > 0 ? "+" : ""}${d.toFixed(2)})`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-ink-muted">Search only, against the judged relevance labels. Answers are not re-run (the full evaluation takes about 90 minutes).</p>
    </div>
  );
}

function Profiles({
  disabled,
  onApplied,
  onStatus,
}: {
  disabled: boolean;
  onApplied: (s: ConfigSetting[]) => void;
  onStatus: (s: string | null) => void;
}) {
  const [profiles, setProfiles] = useState<ConfigProfile[]>([]);
  const [name, setName] = useState("");

  useEffect(() => {
    api.profiles().then((r) => setProfiles(r.profiles)).catch(() => setProfiles([]));
  }, []);

  async function run(f: () => Promise<void>) {
    onStatus(null);
    try {
      await f();
    } catch (e) {
      onStatus((e as Error).message);
    }
  }

  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">Profiles</h2>
      <div className="cf-card space-y-3 p-4">
        <p className="text-xs text-ink-muted">A profile stores every editable setting as it is now, so a tested setup can be restored in one step.</p>
        {profiles.length === 0 ? (
          <p className="text-sm text-ink-muted">No saved profiles.</p>
        ) : (
          <ul className="divide-y divide-line">
            {profiles.map((p) => (
              <li key={p.name} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="font-medium">{p.name}</span>
                <span className="text-xs text-ink-muted">
                  {Object.keys(p.differs).length === 0 ? "same as startup" : `${Object.keys(p.differs).length} changed: ${Object.keys(p.differs).join(", ")}`}
                </span>
                <span className="ml-auto flex gap-2">
                  <button
                    className="rounded-md border border-line px-2 py-0.5 text-xs disabled:opacity-50"
                    disabled={disabled}
                    onClick={() => run(async () => (onApplied((await api.applyProfile(p.name, false)).settings), onStatus(`Profile "${p.name}" applied (not saved).`)))}
                  >
                    Apply
                  </button>
                  <button
                    className="text-xs text-ink-muted hover:underline disabled:opacity-50"
                    disabled={disabled}
                    onClick={() => run(async () => setProfiles((await api.deleteProfile(p.name)).profiles))}
                  >
                    Delete
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => (setProfiles((await api.saveProfile(name)).profiles), setName(""), onStatus(`Saved the current settings as "${name}".`)));
          }}
        >
          <input
            className="w-full rounded-md border border-line bg-background px-2 py-1.5 text-sm outline-none focus:border-brand"
            placeholder="Profile name, e.g. fast answers"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button className="cf-btn rounded-md border border-line px-3 py-1.5 text-sm disabled:opacity-50" disabled={disabled || !name.trim()}>
            Save current
          </button>
        </form>
      </div>
    </section>
  );
}
