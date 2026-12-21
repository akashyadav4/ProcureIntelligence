"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api/client";
import type { Role } from "@/lib/api/types";
import { ChevronDown, LogOut, Menu, Moon, Sun, X } from "lucide-react";
import { IntakePill } from "./intake-pill";
import { pageFor } from "./page-meta";
import { useAuth } from "./auth";

type Leaf = { href: string; label: string };
type Group = { label: string; roles: Role[]; items: Leaf[] };

// The admin pages, grouped as the sidebar shows them. (The planner pages are not in this app.)
const NAV: Group[] = [
  { label: "Pipeline", roles: ["admin"], items: [
    { href: "/pipeline", label: "Connectors" }, { href: "/pipeline/events", label: "Event log" }, { href: "/pipeline/rules", label: "Rules" },
    { href: "/pipeline/debug", label: "Debugging" }] },
  { label: "Data layer", roles: ["admin"], items: [
    { href: "/data", label: "Flow" }, { href: "/data/model", label: "Data model" }, { href: "/data/target", label: "Target" },
    { href: "/data/sources", label: "Sources and contract" }, { href: "/data/activity", label: "Activity" },
    { href: "/data/coverage", label: "Coverage" }, { href: "/data/api", label: "API" }] },
  { label: "Quality", roles: ["admin"], items: [
    { href: "/evaluation", label: "Overview" }, { href: "/evaluation/comparisons", label: "Comparisons" },
    { href: "/evaluation/model", label: "Prediction model" }] },
  { label: "Settings", roles: ["admin"], items: [
    { href: "/config", label: "Accounts" }, { href: "/config/models", label: "Models" },
    { href: "/config/background-work", label: "Background work" }, { href: "/config/search", label: "Search" },
    { href: "/config/answer-checks", label: "Answer checks" }, { href: "/config/assessment", label: "Assessment" },
    { href: "/config/passages", label: "Passages" }, { href: "/config/data-scope", label: "Data scope" }] },
];

// A group's root page ("/data", "/pipeline", "/evaluation", "/config") is active only on itself; any other page on its own path and below it.
const ROOTS = ["/data", "/pipeline", "/evaluation", "/config"];
const here = (path: string, href: string) => (ROOTS.includes(href) ? path === href : path === href || path.startsWith(href + "/"));

function SideNav({ role, onGo }: { role: Role; onGo: () => void }) {
  const path = usePathname();
  const groups = NAV.filter((g) => g.roles.includes(role));
  const active = groups.find((g) => g.items.some((i) => here(path, i.href)))?.label ?? null;
  // Only the group the current page is in is unfolded. A click on a group's name folds or unfolds it (several can be open); moving to a page in
  // another group folds what was unfolded by hand, so the menu stays short.
  const [state, setState] = useState<{ at: string | null; open: Record<string, boolean> }>({ at: active, open: {} });
  if (state.at !== active) setState({ at: active, open: {} });
  const isOpen = (label: string) => state.open[label] ?? label === active;
  const toggle = (label: string) => setState((st) => ({ ...st, open: { ...st.open, [label]: !(st.open[label] ?? label === active) } }));
  return (
    <nav aria-label="Pages" className="flex flex-col gap-0.5 text-sm">
      {groups.map((g) => {
        if (g.items.length === 1) {
          const on = here(path, g.items[0].href);
          return (
            <Link key={g.label} href={g.items[0].href} onClick={onGo} aria-current={on ? "page" : undefined}
              className={`mt-1 flex min-h-10 items-center gap-2 rounded-md px-3 font-bold transition-colors first:mt-0 ${on ? "bg-white/10 text-white shadow-[inset_3px_0_0_var(--accent-line)]" : "text-menu-ink hover:bg-white/10 hover:text-white"}`}>
              {g.label}
            </Link>
          );
        }
        const open = isOpen(g.label);
        const id = `nav-${g.label.replace(/\s+/g, "-").toLowerCase()}`;
        return (
          <div key={g.label} className="mt-1 first:mt-0">
            <button type="button" onClick={() => toggle(g.label)} aria-expanded={open} aria-controls={id}
              className={`flex min-h-10 w-full items-center gap-2 rounded-md px-3 text-left text-sm font-bold transition-colors hover:bg-white/10 hover:text-white ${g.label === active ? "text-white" : "text-menu-ink"}`}>
              <span className="flex-1">{g.label}</span>
              <ChevronDown size={14} aria-hidden className={`transition-transform ${open ? "" : "-rotate-90"}`} />
            </button>
            {open && (
              <div id={id} className="mt-0.5">
                {g.items.map((i) => {
                  const on = here(path, i.href);
                  return (
                    <Link key={i.href} href={i.href} onClick={onGo} aria-current={on ? "page" : undefined}
                      className={`flex min-h-10 items-center rounded-md py-1 pl-6 pr-2 transition-colors ${on ? "bg-white/10 font-semibold text-white shadow-[inset_3px_0_0_var(--accent-line)]" : "text-menu-ink hover:bg-white/10 hover:text-white"}`}>
                      {i.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

/** The signed-in user: an avatar in the top bar that opens a menu with the options (theme, sign out). */
function Account({ dark, onTheme }: { dark: boolean; onTheme: () => void }) {
  const { user, refresh } = useAuth();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  if (!user) return null;
  async function signOut() {
    await api.logout().catch(() => null);
    setOpen(false);
    await refresh();
  }
  const menu = (
    <div role="menu" className={`absolute z-50 w-56 max-w-[calc(100vw-1.5rem)] rounded-lg border border-line bg-surface p-1 shadow-[0_8px_24px_rgba(0,0,0,0.14)] right-0 mt-1`}>
      <div className="px-3 py-2 text-xs text-ink-muted">Signed in as <span className="font-medium text-foreground">{user.username}</span> · <span className="capitalize">{user.role}</span></div>
      <button role="menuitem" onClick={() => { onTheme(); setOpen(false); }} className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm transition-colors hover:bg-subtle">
        {dark ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />} {dark ? "Light theme" : "Dark theme"}
      </button>
      {user.mode === "local" ? (
        <button role="menuitem" onClick={signOut} className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm transition-colors hover:bg-subtle">
          <LogOut size={14} aria-hidden /> Sign out
        </button>
      ) : <p className="px-3 py-2 text-xs text-ink-muted">Signed in through your organisation.</p>}
    </div>
  );
  const avatar = (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-[11px] font-semibold uppercase text-on-brand" aria-hidden>
      {user.username.slice(0, 2)}
    </span>
  );
  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu, signed in as ${user.username}`} title={`${user.username} · ${user.role}`}
        className="grid size-9 place-items-center rounded-full transition-shadow hover:ring-2 hover:ring-brand/30">
        {avatar}
      </button>
      {open && menu}
    </div>
  );
}

/** The app frame: a thin top bar (the page menu button below lg and the product name) and, for an admin, a full-height sidebar of the pages that is always
 * there from lg up and a slide-in drawer below it. The account menu is in the top bar, and the page footer spans the full width. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [drawer, setDrawer] = useState(false);     // the page menu below lg
  useEffect(() => {
    if (!drawer) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [drawer]);
  const [dark, setDark] = useState(false);
  useEffect(() => {   // the theme chosen before, in this browser
    let saved: string | null = null;
    try { saved = localStorage.getItem("procintel.theme"); } catch { /* storage blocked */ }
    if (saved === "dark") { document.documentElement.dataset.theme = "dark"; setDark(true); } // eslint-disable-line react-hooks/set-state-in-effect
  }, []);
  function toggleTheme() {
    const next = !dark;
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try { localStorage.setItem("procintel.theme", next ? "dark" : "light"); } catch { /* storage blocked */ }
    setDark(next);
  }
  const sidebar = user?.role === "admin";
  const path = usePathname();
  if (["/welcome", "/login", "/login/admin"].includes(path)) return <>{children}</>;   // the sign-in screens bring their own frame
  const crumb = sidebar ? pageFor(path) : undefined;
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex flex-1 items-start">
        {sidebar && (
          <>
            {drawer && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setDrawer(false)} aria-hidden />}
            <aside id="page-drawer"
              className={`fixed inset-y-0 left-0 z-50 flex w-60 max-w-[85vw] flex-col overflow-hidden bg-menu pl-[max(0.75rem,env(safe-area-inset-left))] pr-3 transition-transform lg:sticky lg:top-0 lg:z-30 lg:h-dvh lg:w-60 lg:max-w-none lg:translate-x-0 lg:shrink-0 print:hidden ${drawer ? "translate-x-0" : "-translate-x-full"}`}>
              <Link href="/" onClick={() => setDrawer(false)} className="flex h-14 shrink-0 items-center gap-2 px-3" aria-label="WBG PRISM Admin home">
                <span className="text-lg font-bold tracking-tight text-white">WBG PRISM</span>
                <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-line">Admin</span>
              </Link>
              <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto pb-4 pt-2">
                {user && <SideNav role={user.role} onGo={() => setDrawer(false)} />}
              </div>
              <button type="button" onClick={() => setDrawer(false)} aria-label="Close the page menu" className="absolute right-2 top-3 grid size-8 place-items-center rounded-md text-menu-muted hover:bg-white/10 hover:text-white lg:hidden"><X size={18} aria-hidden /></button>
            </aside>
          </>
        )}
        <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface pt-[env(safe-area-inset-top)] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] print:hidden lg:px-8">
            {sidebar && (
              <button type="button" onClick={() => setDrawer(true)} aria-expanded={drawer} aria-controls="page-drawer" aria-label="Open the page menu"
                className="grid size-9 place-items-center rounded-md transition-colors hover:bg-subtle lg:hidden">
                <Menu size={18} aria-hidden />
              </button>
            )}
            <Link href="/" className={`flex min-w-0 shrink-0 items-center gap-2 ${sidebar ? "lg:hidden" : ""}`} aria-label="WBG PRISM Admin home">
              <span className="text-base font-bold tracking-tight">WBG PRISM</span>
              <span className="rounded bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-brand-strong">Admin</span>
            </Link>
            {crumb && (
              <nav aria-label="Breadcrumb" className="ml-3 hidden min-w-0 items-center gap-2 text-sm text-ink-muted md:flex lg:ml-0">
                <span>{crumb.group}</span><span aria-hidden>/</span><strong className="truncate font-semibold text-foreground" aria-current="page">{crumb.title}</strong>
              </nav>
            )}
            <span className="flex-1" />
            {sidebar && path !== "/data" && <IntakePill />}
            {user && <Account dark={dark} onTheme={toggleTheme} />}
          </header>
          <main className="w-full flex-1 px-4 py-8 pr-[max(1rem,env(safe-area-inset-right))] lg:px-8">{children}</main>
        </div>
      </div>
      <footer className="bg-black px-4 text-white print:hidden lg:px-8">
            <div className="mx-auto flex min-h-14 max-w-[1400px] flex-wrap items-center justify-between gap-x-8 gap-y-2 py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {/* eslint-disable-next-line @next/next/no-img-element -- the logo is an SVG file served as it is */}
                <img src="/world-bank-group-logo-on-dark.svg" alt="World Bank Group" width={143} className="h-auto w-[143px] opacity-75 grayscale" />
                <span aria-hidden="true" className="hidden h-6 w-px bg-white/50 sm:block" />
                <ul className="flex flex-wrap items-center" aria-label="World Bank Group institutions">
                  {[["IBRD", "https://www.worldbank.org/ibrd"], ["IDA", "https://www.worldbank.org/ida/"], ["IFC", "https://www.ifc.org/"], ["MIGA", "https://www.miga.org/"], ["ICSID", "https://icsid.worldbank.org/"]].map(([n, h]) => (
                    <li key={n}><a href={h} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center px-2 text-[.8125rem] font-bold tracking-wide text-white no-underline opacity-60 transition-opacity hover:underline hover:opacity-100 focus-visible:opacity-100">{n}</a></li>
                  ))}
                </ul>
              </div>
              <p className="m-0 text-xs leading-5 text-white/70">© 2026 The World Bank Group, All Rights Reserved.</p>
            </div>
          </footer>
    </div>
  );
}
