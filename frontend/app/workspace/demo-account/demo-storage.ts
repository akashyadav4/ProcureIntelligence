"use client";

import { useEffect, useSyncExternalStore } from "react";
import { demoStoreKeys, type DemoSession, type DemoStoreKey } from "./demo-state";

const endpoint = "/api/demo-profile";
const profileEvent = "prism-demo-profile";
type ProfileState = { session: DemoSession; saving: boolean; saveError: string };
let state: ProfileState | undefined;
let started = false;
let inFlight: Promise<boolean> | undefined;
const pending = new Map<DemoStoreKey, string>();

function notify() {
  window.dispatchEvent(new Event(profileEvent));
}

function setSession(session: DemoSession) {
  state = { session, saving: false, saveError: "" };
  notify();
  for (const key of demoStoreKeys) window.dispatchEvent(new Event(key));
}

function subscribe(listener: () => void) {
  window.addEventListener(profileEvent, listener);
  return () => window.removeEventListener(profileEvent, listener);
}

async function loadSession() {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) {
    setSession({ profile: null, stores: null });
    return;
  }
  try {
    const response = await fetch(endpoint);
    if (!response.ok) throw new Error("Could not load the James profile.");
    setSession(await response.json());
  } catch {
    setSession({ profile: null, stores: null });
  }
}

export function useDemoProfile() {
  const profile = useSyncExternalStore(subscribe, () => state, () => undefined);
  useEffect(() => {
    if (started) return;
    started = true;
    void loadSession();
  }, []);
  return profile;
}

export function isDemoSignedIn() {
  return !!state?.session.stores;
}

export function readUserValue(key: DemoStoreKey) {
  return state?.session.stores
    ? pending.get(key) ?? state.session.stores[key]?.value ?? null
    : window.localStorage.getItem(key);
}

export function writeUserValue(key: DemoStoreKey, value: string) {
  if (!state?.session.stores) {
    window.localStorage.setItem(key, value);
    return;
  }
  pending.set(key, value);
  void flushDemoWorkspace();
}

export function flushDemoWorkspace(): Promise<boolean> {
  if (inFlight) return inFlight;
  if (!state?.session.stores || !pending.size) return Promise.resolve(true);

  const stores = state.session.stores;
  state = { ...state, saving: true, saveError: "" };
  notify();

  async function write() {
    let error = "";
    try {
      for (const [key, value] of pending) {
        const body = JSON.stringify({ key, value, revision: stores[key]?.revision ?? 0 });
        const response = await fetch(endpoint, {
          method: "PUT", headers: { "Content-Type": "application/json" }, body,
          keepalive: new Blob([body]).size < 60_000,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? "Could not save James’s workspace.");
        stores[key] = { value, revision: result.revision };
        const latest = pending.get(key);
        pending.delete(key);
        if (latest !== undefined && latest !== value) pending.set(key, latest);
      }
    } catch (caught) {
      error = caught instanceof Error && !(caught instanceof TypeError)
        ? caught.message : "Could not save James’s workspace. Retry when the server is available.";
    }
    if (state) state = { ...state, saving: false, saveError: error };
    notify();
    return !error;
  }

  inFlight = write().finally(() => { inFlight = undefined; });
  return inFlight;
}

export async function changeDemoSession(signIn: boolean) {
  if (!signIn && !await flushDemoWorkspace()) throw new Error("Save the pending changes before signing out.");
  const response = await fetch(endpoint, { method: signIn ? "POST" : "DELETE" });
  const session = await response.json();
  if (!response.ok) throw new Error(session.message ?? "Could not change the demo session.");
  setSession(session);
}
