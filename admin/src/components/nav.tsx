"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api/client";
import type { Role } from "@/lib/api/types";
import { ChartLine, ChevronDown, Database, LogOut, Menu, Moon, Settings, Sun, Workflow, X } from "lucide-react";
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
    { href: "/config/passages", label: "Passages" }] },
];

// A group's root page ("/data", "/pipeline", "/evaluation", "/config") is active only on itself; any other page on its own path and below it.
const ROOTS = ["/data", "/pipeline", "/evaluation", "/config"];
const here = (path: string, href: string) => (ROOTS.includes(href) ? path === href : path === href || path.startsWith(href + "/"));

function SideNav({ role, onGo }: { role: Role; onGo: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Pages" className="flex flex-col gap-0.5 text-sm">
      {NAV.filter((g) => g.roles.includes(role)).map((g) => {
        const Icon = g.icon;
        if (g.items.length === 1) {
          const on = here(path, g.items[0].href);
          return (
            <Link key={g.label} href={g.items[0].href} onClick={onGo} aria-current={on ? "page" : undefined}
              className={`mt-3 flex min-h-9 items-center gap-2 rounded-md px-2 transition-colors first:mt-0 ${on ? "bg-brand-soft font-medium text-brand-strong" : "hover:bg-subtle"}`}>
              <Icon size={16} strokeWidth={1.75} aria-hidden /> {g.label}
            </Link>
          );
        }
        return (
          <div key={g.label} className="mt-3 first:mt-0">
            <p className="flex items-center gap-2 px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              <Icon size={14} strokeWidth={1.75} aria-hidden /> {g.label}
            </p>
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
        );
      })}
    </nav>
  );
}

/** The app frame: a thin top bar (page menu button below lg, the product name, the user's menu) and, for an admin, a sidebar of
 * the pages that is always there from lg up and a slide-in drawer below it. The page content scrolls in the main area. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, refresh } = useAuth();
  const [open, setOpen] = useState(false);         // the user's menu
  const [drawer, setDrawer] = useState(false);     // the page menu below lg
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open && !drawer) return;
    const away = (e: MouseEvent) => { if (open && !menu.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); setDrawer(false); } };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open, drawer]);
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
  async function signOut() {
    await api.logout().catch(() => null);
    setOpen(false);
    await refresh();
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
        {user && (
          <div ref={menu} className="relative shrink-0">
            <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
              className="flex items-center gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-subtle">
              <span className="grid size-7 place-items-center rounded-full bg-foreground text-[11px] font-semibold uppercase text-background" aria-hidden>
                {user.username.slice(0, 2)}
              </span>
              <span className="hidden text-left leading-tight sm:block">
                <span className="block text-sm">{user.username}</span>
                <span className="block text-[11px] capitalize text-ink-muted">{user.role}</span>
              </span>
              <ChevronDown size={14} className="text-ink-muted" aria-hidden />
            </button>
            {open && (
              <div role="menu" className="absolute right-0 z-50 mt-1 w-56 max-w-[calc(100vw-1.5rem)] rounded-lg border border-line bg-surface p-1 shadow-[0_8px_24px_rgba(0,0,0,0.12)]">
                <div className="px-3 py-2 text-xs text-ink-muted">Signed in as <span className="font-medium text-foreground">{user.username}</span> · <span className="capitalize">{user.role}</span></div>
                <button role="menuitem" onClick={toggleTheme} className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm transition-colors hover:bg-subtle">
                  {dark ? <Sun size={14} aria-hidden /> : <Moon size={14} aria-hidden />} {dark ? "Light theme" : "Dark theme"}
                </button>
                {user.mode === "local" ? (
                  <button role="menuitem" onClick={signOut} className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm transition-colors hover:bg-subtle">
                    <LogOut size={14} aria-hidden /> Sign out
                  </button>
                ) : <p className="px-3 py-2 text-xs text-ink-muted">Signed in through your organisation.</p>}
              </div>
            )}
          </div>
        )}
      </header>
      <div className="flex flex-1 items-start">
        {sidebar && (
          <>
            {drawer && <div className="fixed inset-0 top-12 z-40 bg-black/40 lg:hidden" onClick={() => setDrawer(false)} aria-hidden />}
            <aside id="page-drawer"
              className={`fixed bottom-0 left-0 top-12 z-50 w-64 max-w-[85vw] overflow-y-auto border-r border-line bg-surface px-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pt-3 transition-transform lg:sticky lg:z-30 lg:block lg:h-[calc(100dvh-3rem)] lg:w-60 lg:max-w-none lg:translate-x-0 lg:shrink-0 print:hidden ${drawer ? "translate-x-0" : "-translate-x-full"}`}>
              {user && <SideNav role={user.role} onGo={() => setDrawer(false)} />}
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
