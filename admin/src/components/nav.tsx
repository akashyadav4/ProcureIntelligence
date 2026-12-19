"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api/client";
import type { Role } from "@/lib/api/types";
import { ChartLine, ChevronDown, Database, LogOut, Menu, Moon, MoreHorizontal, Settings, Sun, Workflow, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "./auth";

type Leaf = { href: string; label: string };
type Group = { label: string; icon: LucideIcon; roles: Role[]; items: Leaf[] };

// The admin pages, grouped as the sidebar shows them. (The planner pages are not in this app.)
const NAV: Group[] = [
  { label: "Data layer", icon: Database, roles: ["admin"], items: [
    { href: "/data", label: "Flow" }, { href: "/data/model", label: "Data model" }, { href: "/data/target", label: "Target" },
    { href: "/data/sources", label: "Sources and contract" }, { href: "/data/activity", label: "Activity" },
    { href: "/data/coverage", label: "Coverage" }, { href: "/data/api", label: "API" }] },
  { label: "Pipeline", icon: Workflow, roles: ["admin"], items: [
    { href: "/pipeline", label: "Connectors" }, { href: "/pipeline/events", label: "Event log" }, { href: "/pipeline/rules", label: "Rules" },
    { href: "/pipeline/upload", label: "Upload" }, { href: "/pipeline/debug", label: "Debugging" }] },
  { label: "Quality", icon: ChartLine, roles: ["admin"], items: [
    { href: "/evaluation", label: "Overview" }, { href: "/evaluation/comparisons", label: "Comparisons" },
    { href: "/evaluation/model", label: "Prediction model" }] },
  { label: "Settings", icon: Settings, roles: ["admin"], items: [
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
        const Icon = g.icon;
        if (g.items.length === 1) {
          const on = here(path, g.items[0].href);
          return (
            <Link key={g.label} href={g.items[0].href} onClick={onGo} aria-current={on ? "page" : undefined}
              className={`mt-1 flex min-h-9 items-center gap-2 rounded-md px-2 transition-colors first:mt-0 ${on ? "bg-brand-soft font-medium text-brand-strong" : "hover:bg-subtle"}`}>
              <Icon size={16} strokeWidth={1.75} aria-hidden /> {g.label}
            </Link>
          );
        }
        const open = isOpen(g.label);
        const id = `nav-${g.label.replace(/\s+/g, "-").toLowerCase()}`;
        return (
          <div key={g.label} className="mt-1 first:mt-0">
            <button type="button" onClick={() => toggle(g.label)} aria-expanded={open} aria-controls={id}
              className={`flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-subtle ${g.label === active ? "font-medium text-foreground" : "text-ink-muted"}`}>
              <Icon size={16} strokeWidth={1.75} aria-hidden />
              <span className="flex-1">{g.label}</span>
              <ChevronDown size={14} aria-hidden className={`transition-transform ${open ? "" : "-rotate-90"}`} />
            </button>
            {open && (
              <div id={id} className="mt-0.5">
                {g.items.map((i) => {
                  const on = here(path, i.href);
                  return (
                    <Link key={i.href} href={i.href} onClick={onGo} aria-current={on ? "page" : undefined}
                      className={`flex min-h-9 items-center rounded-md py-1 pl-8 pr-2 transition-colors ${on ? "bg-brand-soft font-medium text-brand-strong" : "text-ink-muted hover:bg-subtle hover:text-foreground"}`}>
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

/** The signed-in user: the avatar and name, and a "···" button with the options (theme, sign out). In the sidebar it is the bottom row and the
 * menu opens upwards; without a sidebar it sits in the top bar and opens downwards. */
function Account({ where, dark, onTheme }: { where: "sidebar" | "bar"; dark: boolean; onTheme: () => void }) {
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
    <div role="menu" className={`absolute z-50 w-56 max-w-[calc(100vw-1.5rem)] rounded-lg border border-line bg-surface p-1 shadow-[0_8px_24px_rgba(0,0,0,0.14)] ${where === "sidebar" ? "bottom-full left-0 mb-2" : "right-0 mt-1"}`}>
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
    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground text-[11px] font-semibold uppercase text-background" aria-hidden>
      {user.username.slice(0, 2)}
    </span>
  );
  if (where === "bar") {
    return (
      <div ref={box} className="relative shrink-0">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} className="flex items-center gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-subtle">
          {avatar}
          <span className="hidden text-left leading-tight sm:block">
            <span className="block text-sm">{user.username}</span>
            <span className="block text-[11px] capitalize text-ink-muted">{user.role}</span>
          </span>
          <ChevronDown size={14} className="text-ink-muted" aria-hidden />
        </button>
        {open && menu}
      </div>
    );
  }
  return (
    <div ref={box} className="relative flex items-center gap-2 border-t border-line px-1 pt-2">
      {avatar}
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-sm">{user.username}</span>
        <span className="block text-[11px] capitalize text-ink-muted">{user.role}</span>
      </span>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Account options"
        className="grid size-8 place-items-center rounded-md text-ink-muted transition-colors hover:bg-subtle hover:text-foreground">
        <MoreHorizontal size={16} aria-hidden />
      </button>
      {open && menu}
    </div>
  );
}

/** The app frame: a thin top bar (the page menu button below lg and the product name) and, for an admin, a sidebar of the pages that is always
 * there from lg up and a slide-in drawer below it, with the signed-in user at its bottom. The page content scrolls in the main area. */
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
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 flex h-12 items-center gap-2 border-b border-line bg-surface pt-[env(safe-area-inset-top)] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] print:hidden">
        {sidebar && (
          <button type="button" onClick={() => setDrawer((d) => !d)} aria-expanded={drawer} aria-controls="page-drawer"
            aria-label={drawer ? "Close the page menu" : "Open the page menu"}
            className="grid size-9 place-items-center rounded-md transition-colors hover:bg-subtle lg:hidden">
            {drawer ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}
          </button>
        )}
        <Link href="/" className="flex min-w-0 items-center gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-brand-2" aria-hidden>
            <svg viewBox="0 0 24 24" className="size-3.5 fill-none stroke-white" strokeWidth={2.2} strokeLinecap="round"><path d="M4 7h9M4 12h14M4 17h7" /></svg>
          </span>
          <span className="truncate text-sm font-semibold">Procurement Intelligence</span>
        </Link>
        <span className="flex-1" />
        {user && !sidebar && <Account where="bar" dark={dark} onTheme={toggleTheme} />}
      </header>
      <div className="flex flex-1 items-start">
        {sidebar && (
          <>
            {drawer && <div className="fixed inset-0 top-12 z-40 bg-black/40 lg:hidden" onClick={() => setDrawer(false)} aria-hidden />}
            <aside id="page-drawer"
              className={`fixed bottom-0 left-0 top-12 z-50 flex w-64 max-w-[85vw] flex-col overflow-hidden border-r border-line bg-surface pl-[max(0.5rem,env(safe-area-inset-left))] pr-2 pt-3 transition-transform lg:sticky lg:z-30 lg:block lg:h-[calc(100dvh-3rem)] lg:w-60 lg:max-w-none lg:translate-x-0 lg:shrink-0 print:hidden ${drawer ? "translate-x-0" : "-translate-x-full"}`}>
              <div className="flex h-full min-h-0 flex-col">
                <div className="min-h-0 flex-1 overflow-y-auto pb-2">
                  {user && <SideNav role={user.role} onGo={() => setDrawer(false)} />}
                </div>
                <div className="pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                  <Account where="sidebar" dark={dark} onTheme={toggleTheme} />
                </div>
              </div>
            </aside>
          </>
        )}
        <div className="flex min-h-[calc(100dvh-3rem)] min-w-0 flex-1 flex-col">
          <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 pr-[max(1rem,env(safe-area-inset-right))] lg:px-8">{children}</main>
          <footer className="border-t border-line bg-subtle px-4 py-4 text-xs text-ink-muted print:hidden lg:px-8">
            A prototype built on World Bank open data: Projects, Procurement Notices, Documents &amp; Reports, Finances One and the World
            Development Indicators. Not a World Bank product.
          </footer>
        </div>
      </div>
    </div>
  );
}
