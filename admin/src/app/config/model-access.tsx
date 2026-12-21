"use client";

import { useEffect, useState } from "react";
import { KeyRound, Play, X } from "lucide-react";
import { api } from "@/lib/api/client";
import type { ConfigSetting, ModelProfile, ModelTestResult, ProviderKeyStatus } from "@/lib/api/types";

const ROLES: { role: string; label: string; model: string; base: string }[] = [
  { role: "llm", label: "Answer model", model: "llm_model", base: "llm_api_base" },
  { role: "judge", label: "Second checking model", model: "judge_model", base: "judge_api_base" },
  { role: "batch", label: "Model for background work", model: "batch_model", base: "batch_api_base" },
  { role: "embed", label: "Embedding model (search)", model: "embed_model", base: "embed_api_base" },
];

/** The provider whose saved key a model uses: its name's prefix, for a hosted model (no address); as on the server. */
const providerOf = (model: string, base: string, providers: ProviderKeyStatus[]) =>
  !model || base || !model.includes("/") ? null : providers.find((p) => p.provider === model.split("/")[0].toLowerCase()) ?? null;

/** Switch the answer model in one click (saved model profiles), save each provider's API key once, and test each model.
 * A profile holds only the model (name, address, options), so a switch changes nothing else; a hosted model uses its
 * provider's saved key, a server of your own needs none. Keys are kept on the server and never shown again. */
export type ModelTab = "roles" | "source" | "keys" | "profiles";

export function ModelAccess({ settings, onSettings, tab, onTab }: { settings: ConfigSetting[]; onSettings: (s: ConfigSetting[]) => void; tab: ModelTab; onTab: (t: ModelTab) => void }) {
  const [providers, setProviders] = useState<ProviderKeyStatus[]>([]);
  const [profiles, setProfiles] = useState<ModelProfile[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [name, setName] = useState("");
  useEffect(() => {
    api.providerKeys().then((r) => setProviders(r.providers)).catch(() => setProviders([]));
    api.modelProfiles().then((r) => setProfiles(r.profiles)).catch(() => setProfiles([]));
  }, []);
  const value = (k: string) => String(settings.find((s) => s.key === k)?.value ?? "");
  const source = value("model_source") === "gateway" ? "gateway" : "custom";

  async function use(p: ModelProfile) {
    setBusy(p.name);
    try {
      const r = await api.applyModelProfile(p.name);
      onSettings(r.settings);
      setProfiles(r.profiles);
      const prov = providers.find((x) => x.provider === p.provider);
      setNote(`Now using ${p.model}; the next question goes to it.${prov && !prov.set ? ` Save a ${prov.label} key below first.` : ""}`);
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function saveProfile() {
    try {
      setProfiles((await api.saveModelProfile(name.trim())).profiles);
      setNote(`Saved "${name.trim()}": the answer model as it is set now.`);
      setName("");
    } catch (e) {
      setNote((e as Error).message);
    }
  }
  async function removeProfile(p: ModelProfile) {
    setProfiles((await api.removeModelProfile(p.name).catch(() => ({ profiles }))).profiles);
  }

  const gateway = source === "gateway";
  const tabs: [ModelTab, string][] = [["roles", "Model roles"], ["source", "Source and gateway"], ["keys", "API keys"], ["profiles", "Saved profiles"]];
  const visible = gateway ? tabs.filter(([id]) => id === "roles" || id === "source") : tabs;
  const active = visible.some(([id]) => id === tab) ? tab : "roles";
  return (
    <section className="space-y-5">
      <div role="tablist" aria-label="Models" className="tabs-scroll flex gap-1 overflow-x-auto border-b border-line">
        {visible.map(([id, text]) => (
          <button key={id} type="button" role="tab" aria-selected={active === id} onClick={() => onTab(id)}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm ${active === id ? "border-brand-2 font-semibold" : "border-transparent text-ink-muted hover:text-foreground"}`}>{text}</button>
        ))}
      </div>

      {active === "roles" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {ROLES.map((r) => gateway
            ? <RoleCard key={r.role} label={r.label} role={r.role} model={value(`gateway_${r.role}_model`)} base="" provider={null} gateway />
            : <RoleCard key={r.role} label={r.label} role={r.role} model={value(r.model)} base={value(r.base)}
                provider={providerOf(value(r.model) || (r.role === "batch" ? value("llm_model") : ""), r.role === "batch" && !value(r.model) ? value("llm_api_base") : value(r.base), providers)} />)}
        </div>
      )}

      {active === "source" && <div className="cf-card p-5"><SourceSwitch settings={settings} onSettings={onSettings} /></div>}

      {active === "keys" && <div className="cf-card p-5"><ProviderKeys providers={providers} onChange={setProviders} /></div>}

      {active === "profiles" && (
        <div className="cf-card space-y-3 p-5">
          <div>
            <p className="font-semibold">Saved profiles</p>
            <p className="mt-0.5 text-sm text-ink-muted">Switch the answer model from a saved profile. Hosted models use a saved key; a local server requires none.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {profiles.length === 0 && <span className="text-sm text-ink-muted">No saved profiles. Configure a model, then save it here.</span>}
            {profiles.map((p) => (
              <span key={p.name} className={`inline-flex items-center rounded-md border text-sm ${p.active ? "border-brand bg-brand-soft" : "border-line"}`}>
                <button type="button" disabled={p.active || busy !== null} onClick={() => void use(p)} title={`${p.model}${p.api_base ? ` at ${p.api_base}` : ""}`}
                  className={`min-h-9 px-3 ${p.active ? "font-semibold" : ""} disabled:cursor-default`}>
                  {busy === p.name ? "Switching…" : p.name}{p.active ? " (in use)" : ""}
                </button>
                {!p.active && (
                  <button type="button" aria-label={`Remove ${p.name}`} onClick={() => void removeProfile(p)} className="px-2 text-ink-muted hover:text-risk-high">
                    <X size={13} aria-hidden />
                  </button>
                )}
              </span>
            ))}
          </div>
          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void saveProfile(); }}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Cloud: GPT-5"
              className="min-h-10 w-full max-w-xs rounded-md border border-field-line/60 bg-surface px-3 text-sm outline-none focus:border-brand" />
            <button type="submit" disabled={!name.trim()} className="min-h-10 rounded-md border border-brand px-4 text-sm font-semibold text-brand hover:bg-brand-soft disabled:border-line disabled:text-ink-muted disabled:hover:bg-transparent">
              Save the current answer model
            </button>
          </form>
          {note && <p className="text-xs text-ink-muted">{note}</p>}
        </div>
      )}
    </section>
  );
}

/** Custom (the models, endpoints and keys on this page) or the company gateway (everything from .env, never shown here). */
function SourceSwitch({ settings, onSettings }: { settings: ConfigSetting[]; onSettings: (s: ConfigSetting[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const get = (k: string) => String(settings.find((s) => s.key === k)?.value ?? "");
  const source = get("model_source") === "gateway" ? "gateway" : "custom";
  const status = get("gateway_status");
  async function flip(to: "custom" | "gateway") {
    if (to === source) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.updateConfig({ values: { model_source: to }, save: true });
      if ("errors" in r) setError(Object.values(r.errors).join(" "));
      else onSettings(r.settings);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Model source</p>
      <div role="group" aria-label="Model source" className="inline-flex rounded-md border border-line p-0.5 text-sm">
        {(["custom", "gateway"] as const).map((v) => (
          <button key={v} type="button" disabled={busy} aria-pressed={source === v} onClick={() => void flip(v)}
            className={`rounded px-3 py-1.5 ${source === v ? "bg-brand font-medium" : "text-ink-muted hover:text-ink"} disabled:opacity-60`}>
            {v === "custom" ? "Custom models" : "Company gateway"}
          </button>
        ))}
      </div>
      <p className="text-sm text-ink-muted">
        {source === "gateway"
          ? "Every model comes from the company gateway. Its login, addresses and model names are set in the backend's .env file, not here; the custom settings below are kept and come back when you switch back."
          : "Custom models are set on this page; the company gateway uses .env."}
      </p>
      <p className={`text-xs ${status.startsWith("ready") ? "text-risk-low" : "text-ink-muted"}`}>Company gateway: {status || "unknown"}</p>
      {error && <p className="text-sm text-risk-high">{error}</p>}
    </div>
  );
}

function ProviderKeys({ providers, onChange }: { providers: ProviderKeyStatus[]; onChange: (p: ProviderKeyStatus[]) => void }) {
  const [provider, setProvider] = useState("anthropic");
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const saved = providers.filter((p) => p.set);
  async function save() {
    const r = await api.setProviderKey(provider, draft);
    if ("error" in r) return setNote(r.error);
    onChange(r.providers);
    setDraft("");
    setNote("Key saved: every model of this provider uses it from the next request.");
  }
  async function remove(p: string) {
    onChange((await api.removeProviderKey(p)).providers);
  }
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Saved keys</p>
      <div className="flex flex-wrap gap-2 text-sm">
        {saved.length === 0 && <span className="text-ink-muted">No keys saved.</span>}
        {saved.map((p) => (
          <span key={p.provider} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1">
            <KeyRound size={13} className="text-risk-low" aria-hidden /> {p.label}
            <button type="button" aria-label={`Remove the ${p.label} key`} onClick={() => void remove(p.provider)} className="text-ink-muted hover:text-risk-high">
              <X size={13} aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <select value={provider} onChange={(e) => setProvider(e.target.value)} aria-label="Provider"
          className="rounded-md border border-line bg-surface px-2 py-1.5 text-sm">
          {providers.map((p) => <option key={p.provider} value={p.provider}>{p.label}{p.set ? " (saved)" : ""}</option>)}
        </select>
        <input type="password" autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Paste its API key"
          aria-label="API key" className="w-full max-w-xs rounded-md border border-line bg-surface px-3 py-1.5 font-mono text-sm outline-none focus:border-brand-2" />
        <button type="submit" disabled={draft.trim().length < 8} className="rounded-md bg-brand px-3 py-1.5 text-xs font-medium disabled:opacity-40">Save key</button>
      </form>
      {note && <p className="text-xs text-ink-muted">{note}</p>}
    </div>
  );
}

function RoleCard({ label, role, model, base, provider, gateway }: { label: string; role: string; model: string; base: string; provider: ProviderKeyStatus | null; gateway?: boolean }) {
  const [test, setTest] = useState<ModelTestResult | "running" | null>(null);
  async function run() {
    setTest("running");
    setTest(await api.testModel(role).catch((e: Error) => ({ ok: false, model: model || null, error: e.message })));
  }
  const keyText = gateway ? "Company login from .env" : base || (!model && role !== "batch") ? (model || role === "batch" ? "Your own server: no key needed" : "")
    : provider ? (provider.set ? `Uses the saved ${provider.label} key` : `Needs a ${provider.label} key (API keys tab)`) : "";
  const set = !!model || role === "batch";
  const missingKey = provider && !provider.set && !base;
  return (
    <article className="flex flex-col rounded-xl border border-line bg-surface p-5">
      <header className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">{label}</h3>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${model ? "bg-risk-low/10 text-risk-low" : role === "batch" ? "bg-subtle text-ink-muted" : "bg-risk-medium/10 text-risk-medium"}`}>
          {model ? "Set" : role === "batch" ? "Optional" : "Not set"}
        </span>
      </header>
      <p className="mt-3 rounded-md bg-subtle px-3 py-2 font-mono text-sm">{model || (role === "batch" ? "Uses the answer model" : "Not set")}</p>
      <p className="mt-2 text-xs text-ink-muted">{gateway ? (model ? "Company gateway" : "") : base ? `At ${base}` : model ? "Provider's own address" : ""}</p>
      {keyText && <p className={`mt-1 inline-flex items-center gap-1 text-xs ${missingKey ? "text-risk-high" : "text-ink-muted"}`}><KeyRound size={13} aria-hidden /> {keyText}</p>}
      <div className="mt-auto pt-4">
        <button type="button" onClick={() => void run()} disabled={test === "running" || !set}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-brand px-3 text-sm font-semibold text-brand hover:bg-brand-soft disabled:border-line disabled:text-ink-muted disabled:hover:bg-transparent">
          <Play size={12} aria-hidden /> {test === "running" ? "Testing…" : "Test this model"}
        </button>
      </div>
      {test && test !== "running" && (
        test.ok ? (
          <p className="mt-3 text-sm"><span className="font-semibold text-risk-low">Works:</span> {test.model} answered in {test.seconds} s:{" "}
            <span className="italic text-ink-muted">“{test.reply}”</span></p>
        ) : (
          <p className="mt-3 text-sm text-risk-high">Not working{test.model ? ` (${test.model})` : ""}: {test.error}</p>
        )
      )}
    </article>
  );
}
