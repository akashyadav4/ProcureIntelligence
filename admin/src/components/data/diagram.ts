"use client";

import { useEffect, useMemo, useState } from "react";
import type { Node, NodeChange } from "@xyflow/react";

// Shared by the Data layer diagrams (Flow, Data model): cards an admin drags keep their place (saved in this browser),
// a full-screen mode that Esc closes, and the app's own theme for the canvas.

export type XY = { x: number; y: number };

function load(key: string): Record<string, XY> {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};   // storage blocked or unreadable: the computed layout
  }
}

function save(key: string, moved: Record<string, XY>) {
  try {
    if (Object.keys(moved).length) localStorage.setItem(key, JSON.stringify(moved));
    else localStorage.removeItem(key);
  } catch { /* storage blocked: the layout lasts until the page is left */ }
}

/** Positions the admin dragged, applied over the computed layout; kept through live refreshes and page reloads. */
export function useSavedLayout(key: string, nodes: Node[]) {
  const [moved, setMoved] = useState<Record<string, XY>>({});
  useEffect(() => {
    const first = setTimeout(() => setMoved(load(key)), 0);
    return () => clearTimeout(first);
  }, [key]);
  function onNodesChange(changes: NodeChange[]) {
    const next = { ...moved };
    let changed = false;
    for (const c of changes) {
      if (c.type === "position" && c.position) {
        next[c.id] = c.position;
        changed = true;
      }
    }
    if (!changed) return;
    setMoved(next);
    if (changes.some((c) => c.type === "position" && !c.dragging)) save(key, next);   // saved when a drag ends
  }
  function reset() {
    setMoved({});
    save(key, {});
  }
  const shown = useMemo(() => nodes.map((n) => (moved[n.id] ? { ...n, position: moved[n.id] } : n)), [nodes, moved]);
  return { nodes: shown, onNodesChange, reset, hasMoved: Object.keys(moved).length > 0 };
}

/** Full screen on and off; Esc closes it. */
export function useFullScreen() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [full]);
  return [full, setFull] as const;
}

/** The app's own theme (the header's switch sets data-theme on <html>), so a canvas matches the page. */
export function useAppTheme(): "light" | "dark" {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    const first = setTimeout(read, 0);
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { clearTimeout(first); watch.disconnect(); };
  }, []);
  return theme;
}
