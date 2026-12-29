"use client";

import { useMemo, useSyncExternalStore } from "react";
import { readProjects, readStorage, subscribe } from "./workspace-projects";

/** The workspace's own ID of each project saved in it, by the project's catalog ID (P176429). */
export function useSavedProjects() {
  const saved = useSyncExternalStore(subscribe, readStorage, () => "[]");
  return useMemo(() => {
    try {
      return new Map(readProjects(saved).flatMap(({ id, catalog }) => (catalog ? [[catalog.projectId, id] as const] : [])));
    } catch {
      return new Map<string, string>();
    }
  }, [saved]);
}
