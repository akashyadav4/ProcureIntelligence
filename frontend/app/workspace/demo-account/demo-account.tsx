"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { changeDemoSession, flushDemoWorkspace, useDemoProfile } from "./demo-storage";

export function DemoAccount() {
  const state = useDemoProfile();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const profile = state?.session.profile;

  if (!profile) return null;
  const signedIn = !!state.session.stores;
  const initial = /^\p{L}$/u.test(profile.avatar) ? profile.avatar : profile.name.charAt(0).toUpperCase();

  async function changeSession() {
    setBusy(true);
    setError("");
    try {
      await changeDemoSession(!signedIn);
      router.replace("/workspace?view=home");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not change the demo session.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="workspace-account">
      <summary aria-label={signedIn ? `${profile.name}, demo account` : "Demo account"} title={signedIn ? profile.name : "Demo account"}>
        <span className="workspace-account-avatar" aria-hidden="true">{initial}</span>
      </summary>
      <div className="workspace-account-panel">
        <strong>{profile.name}</strong>
        <p>{profile.role} · Demo account</p>
        {signedIn && <p role="status">{state.saving ? "Saving workspace…" : state.saveError || "Workspace saved"}</p>}
        {error && <p role="alert">{error}</p>}
        {state.saveError && <button type="button" className="workspace-account-action" onClick={() => void flushDemoWorkspace()}>Retry save</button>}
        <button type="button" className="workspace-account-action" onClick={changeSession} disabled={busy || state.saving}>
          {busy ? "Please wait…" : signedIn ? "Sign out" : `Sign in as ${profile.name}`}
        </button>
      </div>
    </details>
  );
}
