"use client";

import { Blocks, ClipboardList, FileText, FlaskConical, FolderKanban, LayoutDashboard, PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useRef, type CSSProperties, type ReactNode } from "react";
import { planUrl } from "@/app/(spaces)/plans/phases";
import { useContract, workspaceSchema } from "@/app/(spaces)/shared/contract";
import { SidebarResizer, useSidebar } from "@/components/sidebar";
import { planListSchema, stepLabels } from "../planning/plan-data";
import { usePlanData } from "../planning/use-plans";
import styles from "./workspace-menu.module.css";

type Counts = Record<"active_plans" | "notes" | "open_tasks" | "documents" | "saved_runs" | "extensions_being_checked", number>;
type View = { path: string; href?: string; label: string; Icon: LucideIcon; count?: (counts: Counts) => [number, string] };

const views: View[] = [
  { path: "/my-workspace", label: "Overview", Icon: LayoutDashboard },
  { path: "/workspace", href: "/workspace?view=all", label: "Projects", Icon: FolderKanban },
  { path: "/plans", label: "Procurement plans", Icon: ClipboardList, count: ({ active_plans }) => [active_plans, "not signed yet"] },
  { path: "/documents", label: "Documents", Icon: FileText, count: ({ open_tasks }) => [open_tasks, "open tasks"] },
  { path: "/sandbox", label: "Simulation sandbox", Icon: FlaskConical, count: ({ saved_runs }) => [saved_runs, "saved runs"] },
  { path: "/extensions", label: "Extensions", Icon: Blocks, count: ({ extensions_being_checked }) => [extensions_being_checked, "being checked"] },
];
const within = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

/** The parts of My Workspace. Nothing shows on a page outside it.
    `inside` is for a page deeper than the part's first one that has the same path, and `children` go under the parts. */
export function WorkspaceMenu({ inside, children }: { inside?: boolean; children?: ReactNode }) {
  return <Suspense fallback={null}><Menu inside={inside}>{children}</Menu></Suspense>;
}

function Menu({ inside, children }: { inside?: boolean; children?: ReactNode }) {
  const pathname = usePathname();
  return views.some(({ path }) => within(pathname, path)) ? <OpenMenu pathname={pathname} inside={inside}>{children ?? <RecentPlans pathname={pathname} />}</OpenMenu> : null;
}

function OpenMenu({ pathname, inside, children }: { pathname: string; inside?: boolean; children: ReactNode }) {
  const aside = useRef<HTMLElement>(null);
  const sidebar = useSidebar("workspace", { min: 208, max: 420 });
  const { open, width } = sidebar;
  // Asked for again on each page, so the numbers follow what the person does.
  const counts = useContract("workspace", workspaceSchema, pathname).data?.counts;
  const Toggle = open ? PanelLeftClose : PanelLeftOpen;
  const action = open ? "Close the menu" : "Open the menu";
  return (
    <aside ref={aside} className={styles.menu} data-open={open} style={open && width ? ({ "--menu-width": `${width}px` } as CSSProperties) : undefined}>
      <div className={styles.scroll}>
        <div className={styles.head}>
          {open ? <p>My Workspace</p> : null}
          <button type="button" className={styles.toggle} aria-label={action} title={action} aria-expanded={open} aria-controls="workspace-views" onClick={() => sidebar.setOpen(!open)}><Toggle size={20} aria-hidden="true" /></button>
        </div>
        <nav aria-label="My Workspace" id="workspace-views">
          <ul className={styles.views}>{views.map(({ path, href = path, label, Icon, count }) => {
            const [number, what] = (counts && count?.(counts)) ?? [0, ""];
            return <li key={path}>
              <Link href={href} title={open ? undefined : label} aria-current={!within(pathname, path) ? undefined : inside || pathname !== path ? "true" : "page"}>
                <span className={styles.icon}><Icon size={18} aria-hidden="true" /></span>
                <span className={open ? styles.label : `${styles.label} sr-only`}>{label}</span>
                {open && number ? <span className={styles.count} title={`${number} ${what}`}>{number}<span className="sr-only"> {what}</span></span> : null}
              </Link>
            </li>;
          })}</ul>
        </nav>
        {open ? <div className={styles.more}>{children}</div> : null}
      </div>
      {open ? <div className={styles.resize}><SidebarResizer target={aside} sidebar={sidebar} /></div> : null}
    </aside>
  );
}

function RecentPlans({ pathname }: { pathname: string }) {
  const { data } = usePlanData("/plans?view=mine&status=in_progress&limit=4", planListSchema, pathname);
  if (!data?.items.length) return null;
  return <section aria-labelledby="recent-plans">
    <h2 id="recent-plans">Recent plans</h2>
    <ul className={styles.recent}>{data.items.map(({ id, name, step }) => <li key={id}><Link href={planUrl(id)}>{name}<small>{stepLabels[step]}</small></Link></li>)}</ul>
  </section>;
}
