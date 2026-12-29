"use client";

import { ArrowRight, FileChartColumn, FilePlus2, GitCompareArrows, LayoutDashboard, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { at, reportsSchema, useContract } from "../shared/contract";
import styles from "../shared/spaces.module.css";
import own from "./workbench.module.css";

const pages: { href: string; label: string; Icon: LucideIcon }[] = [
  { href: "/workbench", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/workbench/reports", label: "Reports", Icon: FileChartColumn },
  { href: "/workbench/checks", label: "Data checks", Icon: GitCompareArrows },
];

/** The workbench: its own menu at the side, and the page beside it. */
export function WorkbenchFrame({ children }: { children: ReactNode }) {
  return (
    <div className={`${own.frame} ${styles.bench}`}>
      <aside className={own.side}>
        <Suspense fallback={<Menu pathname="" />}><CurrentMenu /></Suspense>
        <Link className={own.start} href="/workbench/reports/new"><FilePlus2 size={20} aria-hidden="true" /><span><strong>New report</strong><small>From a template</small></span><ArrowRight size={16} aria-hidden="true" /></Link>
      </aside>
      <div className={own.body}><Suspense fallback={<p role="status" className={styles.muted}>Loading…</p>}>{children}</Suspense></div>
    </div>
  );
}

function CurrentMenu() {
  return <Menu pathname={usePathname()} />;
}

function Menu({ pathname }: { pathname: string }) {
  // Asked for again on each page, so a new or renamed report shows up.
  const reports = useContract("workbench/reports", reportsSchema, pathname);
  const recent = reports.data?.items.slice(0, 5) ?? [];
  const current = (href: string) => (pathname === href ? "page" : undefined);
  return (
    <nav aria-label="Data Workbench">
      <p className={own.group}>Workbench</p>
      <ul>{pages.map(({ href, label, Icon }) => <li key={href}><Link href={href} aria-current={current(href)}><Icon size={18} aria-hidden="true" />{label}</Link></li>)}</ul>
      {recent.length ? <div className={own.recent}>
        <p className={own.group}>Recent reports</p>
        <ul>{recent.map(({ id, name }) => <li key={id}><Link href={`/workbench/reports/${at(id)}`} aria-current={current(`/workbench/reports/${id}`)}>{name}</Link></li>)}</ul>
      </div> : null}
    </nav>
  );
}
