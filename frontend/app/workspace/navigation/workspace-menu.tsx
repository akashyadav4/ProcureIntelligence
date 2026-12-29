"use client";

import { ClipboardList, FileText, FolderKanban, LayoutDashboard, PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useRef, type CSSProperties, type ReactNode } from "react";
import { documentCountsSchema, useContract } from "@/app/(spaces)/shared/contract";
import { SidebarResizer, useSidebar } from "@/components/sidebar";
import styles from "./workspace-menu.module.css";

type View = { path: string; href?: string; label: string; Icon: LucideIcon; counted?: string };

const views: View[] = [
  { path: "/my-workspace", label: "Overview", Icon: LayoutDashboard },
  { path: "/workspace", href: "/workspace?view=all", label: "Projects", Icon: FolderKanban },
  { path: "/plans", label: "Procurement plans", Icon: ClipboardList },
  { path: "/documents", label: "Documents", Icon: FileText, counted: "documents" },
];
const within = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

/** The parts of My Workspace. Nothing shows on a page outside it.
    `inside` is for a page deeper than the part's first one that has the same path, and `children` go under the parts. */
export function WorkspaceMenu({ inside, children }: { inside?: boolean; children?: ReactNode }) {
  return <Suspense fallback={null}><Menu inside={inside}>{children}</Menu></Suspense>;
}

function Menu({ inside, children }: { inside?: boolean; children?: ReactNode }) {
  const pathname = usePathname();
  return views.some(({ path }) => within(pathname, path)) ? <OpenMenu pathname={pathname} inside={inside}>{children}</OpenMenu> : null;
}

function OpenMenu({ pathname, inside, children }: { pathname: string; inside?: boolean; children: ReactNode }) {
  const aside = useRef<HTMLElement>(null);
  const sidebar = useSidebar("workspace", { min: 208, max: 420 });
  const { open, width } = sidebar;
  const documents = useContract("document-counts", documentCountsSchema).data?.total;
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
          <ul className={styles.views}>{views.map(({ path, href = path, label, Icon, counted }) => (
            <li key={path}>
              <Link href={href} title={open ? undefined : label} aria-current={!within(pathname, path) ? undefined : inside || pathname !== path ? "true" : "page"}>
                <span className={styles.icon}><Icon size={18} aria-hidden="true" /></span>
                <span className={open ? styles.label : `${styles.label} sr-only`}>{label}</span>
                {open && counted && documents ? <span className={styles.count} title={`${documents} ${counted}`}>{documents.toLocaleString("en-US")}<span className="sr-only"> {counted}</span></span> : null}
              </Link>
            </li>
          ))}</ul>
        </nav>
        {open ? <div className={styles.more}>{children}</div> : null}
      </div>
      {open ? <div className={styles.resize}><SidebarResizer target={aside} sidebar={sidebar} /></div> : null}
    </aside>
  );
}
