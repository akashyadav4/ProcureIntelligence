"use client";

import { ArrowRight, CircleAlert, Eye, EyeOff, Loader2, Lock, ShieldCheck, User } from "lucide-react";
import { SignInLayout } from "@/components/sign-in-layout";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api/client";
import { landingFor, useAuth } from "@/components/auth";

export const field = "h-12 w-full rounded-md border bg-surface px-3 text-sm font-normal";

/** The administrator sign-in page (the backend admits only admin accounts through this portal, procintel.auth.service.PORTALS). */
export function SignInPage({ portal }: { portal: "admin" }) {
  return (
    <SignInLayout>
      <SignInIntro />
      <div className="mt-8"><LoginView portal={portal} /></div>
    </SignInLayout>
  );
}

export function SignInIntro() {
  return (
    <>
      <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-strong"><ShieldCheck size={14} aria-hidden /> Administrator access</p>
      <h1 className="mt-4 text-[2rem] font-semibold leading-tight tracking-tight">Sign in</h1>
      <p className="mt-2 text-ink-muted">Use your administrator account to manage the platform.</p>
    </>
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

  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg border border-risk-high/40 bg-risk-high-soft px-3 py-2.5 text-sm text-risk-high">
          <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> {error}
        </p>
      )}
      <label className="block text-sm font-semibold">
        Username
        <span className="relative mt-1.5 block">
          <User size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden />
          <input className={`${field} pl-10`} autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} required aria-invalid={error ? true : undefined} />
        </span>
      </label>
      <label className="block text-sm font-semibold">
        Password
        <span className="relative mt-1.5 block">
          <Lock size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden />
          <input className={`${field} px-10`} type={show ? "text" : "password"} autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))} required aria-invalid={error ? true : undefined} />
          <button type="button" onClick={() => setShow(!show)} aria-pressed={show} aria-label={show ? "Hide password" : "Show password"}
            className="absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-md text-ink-muted hover:bg-subtle hover:text-foreground">
            {show ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
          </button>
        </span>
        {caps && <span className="mt-1.5 block text-xs font-normal text-risk-medium">Caps Lock is on.</span>}
      </label>
      <button type="submit" disabled={busy || !username || !password}
        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-brand px-3 text-sm font-semibold text-on-brand transition-opacity hover:opacity-90 disabled:opacity-50">
        {busy ? <><Loader2 size={16} className="animate-spin" aria-hidden /> Signing in…</> : <>Sign in <ArrowRight size={16} aria-hidden /></>}
      </button>
      <p className="text-center text-xs text-ink-muted">Accounts are issued by an administrator.</p>
    </form>
  );
}
