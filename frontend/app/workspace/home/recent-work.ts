import { useSyncExternalStore } from "react";
import { z } from "zod";
import { packageTabs } from "../pixie/companion-navigation";

import { recentWorkKey as storageKey } from "../demo-account/demo-state";
import { readUserValue, writeUserValue } from "../demo-account/demo-storage";
const limit = 12;
const workSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("package"), projectId: z.string(), packageId: z.string(), title: z.string(), tab: z.enum(packageTabs) }),
  z.object({ kind: z.literal("chat"), id: z.string() }),
]);
type RecentWork = z.infer<typeof workSchema>;

function snapshot() {
  try {
    return readUserValue(storageKey) ?? "[]";
  } catch {
    return "[]";
  }
}

function readWork(raw: string): RecentWork[] {
  try {
    const { data } = z.array(workSchema).safeParse(JSON.parse(raw));
    return data ?? [];
  } catch {
    return [];
  }
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(storageKey, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(storageKey, listener);
  };
}

export function useRecentWork() {
  return readWork(useSyncExternalStore(subscribe, snapshot, () => "[]"));
}

export function rememberWork(work: RecentWork) {
  const raw = snapshot();
  const other = readWork(raw).filter((item) => {
    if (work.kind === "chat") return item.kind !== "chat" || item.id !== work.id;
    return item.kind !== "package" || item.projectId !== work.projectId || item.packageId !== work.packageId;
  });
  const next = JSON.stringify([work, ...other].slice(0, limit));
  if (next === raw) return;
  try {
    writeUserValue(storageKey, next);
    window.dispatchEvent(new Event(storageKey));
  } catch {
    // shortcut: Recent work is optional if browser storage is unavailable. Use account storage when profiles are available.
  }
}
