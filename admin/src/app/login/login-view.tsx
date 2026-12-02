"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api/client";
import { landingFor, useAuth } from "@/components/auth";

export const field = "w-full rounded-md border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand";

/** The administrator sign-in page (the backend admits only admin accounts through this portal, procintel.auth.service.PORTALS). */
export function SignInPage({ portal }: { portal: "admin" }) {
  return (
    <div className="mx-auto mt-10 max-w-sm space-y-6">
      <div>
        <Link href="/welcome" className="text-xs text-ink-muted underline underline-offset-2">← Procurement Intelligence</Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">Administrator sign-in</h1>
        <p className="mt-1 text-sm text-ink-muted">For running the platform: the data pipeline, models, accounts and settings.</p>
      </div>
      <LoginView portal={portal} />
    </div>
  );
}

export function LoginView({ portal }: { portal: "admin" }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { refresh } = useAuth();
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.login(username, password, portal);
      if ("error" in r) return setError(r.error);
      const user = await refresh();
      router.replace(landingFor(new URLSearchParams(window.location.search).get("next"), user?.role ?? "admin"));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-line bg-surface p-6">
      <label className="block text-sm">
        Username
        <input className={field} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
      </label>
      <label className="block text-sm">
        Password
        <input className={field} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </label>
      {error && <p className="text-sm text-risk-high">{error}</p>}
      <button type="submit" disabled={busy} className="w-full rounded-md bg-brand px-3 py-2 text-sm font-medium text-on-brand disabled:opacity-50">
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
