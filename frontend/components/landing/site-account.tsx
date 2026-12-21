"use client";

import { Bell, Moon, Sun, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { changeDemoSession, useDemoProfile } from "@/app/workspace/demo-account/demo-storage";
import { useTheme } from "@/lib/theme";

type Panel = "notifications" | "profile" | null;

/* The bell and the profile button at the right of the navy bar. Each opens a small
   panel under the bar; Escape, the close button or a click elsewhere shuts it. */
export function SiteAccount() {
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const avatar = useRef<HTMLButtonElement>(null);
  const state = useDemoProfile();
  const [theme, setTheme] = useTheme();
  const dark = theme === "dark";
  const profile = state?.session.profile ?? null;
  const signedIn = !!state?.session.stores;
  const initial = profile ? (/^\p{L}$/u.test(profile.avatar) ? profile.avatar : profile.name.charAt(0).toUpperCase()) : null;

  useEffect(() => {
    if (!panel) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setPanel(null);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [panel]);

  function close() {
    const opener = panel === "notifications" ? bell : avatar;
    setPanel(null);
    opener.current?.focus();
  }

  async function changeSession() {
    setBusy(true);
    setError("");
    try {
      await changeDemoSession(!signedIn);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not change the session.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="site-account" ref={root} onKeyDown={(event) => { if (panel && event.key === "Escape") close(); }}>
      <button
        ref={bell}
        type="button"
        className="site-account-button"
        aria-label="Notifications"
        aria-expanded={panel === "notifications"}
        aria-controls="site-notifications"
        onClick={() => setPanel((current) => (current === "notifications" ? null : "notifications"))}
      >
        <Bell aria-hidden="true" />
      </button>
      <button
        ref={avatar}
        type="button"
        className="site-account-button site-account-avatar"
        aria-label={profile && signedIn ? `${profile.name}, profile` : "Profile"}
        aria-expanded={panel === "profile"}
        aria-controls="site-profile"
        onClick={() => setPanel((current) => (current === "profile" ? null : "profile"))}
      >
        {initial && signedIn ? <span aria-hidden="true">{initial}</span> : <UserRound aria-hidden="true" />}
      </button>

      {panel === "notifications" && (
        <section className="site-account-panel" id="site-notifications" aria-labelledby="site-notifications-title">
          <header>
            <h2 id="site-notifications-title">Notifications</h2>
            <button type="button" className="site-account-close" aria-label="Close notifications" onClick={close}><X aria-hidden="true" /></button>
          </header>
          <p className="site-account-empty">No notifications</p>
        </section>
      )}

      {panel === "profile" && (
        <section className="site-account-panel site-account-profile" id="site-profile" aria-labelledby="site-profile-title">
          <button type="button" className="site-account-close" aria-label="Close profile" onClick={close}><X aria-hidden="true" /></button>
          <div className="site-account-identity">
            <span className="site-account-photo" aria-hidden="true">{initial && signedIn ? initial : <UserRound />}</span>
            <div>
              <h2 id="site-profile-title">{profile && signedIn ? profile.name : "Not signed in"}</h2>
              {profile && signedIn ? (
                <>
                  <p>{profile.role}</p>
                  <p className="site-account-meta">Demo account</p>
                </>
              ) : (
                <p>{profile ? `Sign in as ${profile.name} to keep your projects and chats.` : "Open the workspace to plan a package."}</p>
              )}
            </div>
          </div>
          <div className="site-account-theme">
            <span className="site-account-theme-label" id="site-theme-label">
              {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}Dark theme
            </span>
            <button type="button" role="switch" aria-checked={dark} aria-labelledby="site-theme-label" className="site-switch"
              onClick={() => setTheme(dark ? "light" : "dark")}><span aria-hidden="true" /></button>
          </div>
          {error && <p className="site-account-error" role="alert">{error}</p>}
          <div className="site-account-actions">
            {profile ? (
              <button type="button" className="site-account-action" onClick={changeSession} disabled={busy || state?.saving}>
                {busy ? "Please wait…" : signedIn ? "Sign out" : "Sign in"}
              </button>
            ) : (
              <Link className="site-account-action" href="/workspace">Open the workspace</Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
