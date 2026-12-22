"use client";

import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

const KEY = "prism-theme";
const EVENT = "prism-theme-change";

function read(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

/** The chosen theme. The page sets it before it paints (see the script in app/layout.tsx), so the first render matches. */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore(subscribe, read, () => "light" as Theme);
  function setTheme(next: Theme) {
    if (next === "dark") document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem(KEY, next); } catch { /* storage can be off; the choice then lasts for this visit */ }
    window.dispatchEvent(new Event(EVENT));
  }
  return [theme, setTheme];
}

/** Runs in the <head> before the first paint, so a saved dark choice never flashes light. */
export const themeScript = `try{if(localStorage.getItem("${KEY}")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;
