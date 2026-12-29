"use client";

import { BriefcaseBusiness, ChartColumn, Compass, Layers3, MapPinned, Menu, MessagesSquare, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useRef, useState } from "react";

/* The sections of PRISM, in the order of the wireframe. `paths` are the addresses that belong to each one. */
const links = [
  { id: "search", href: "/assistant", label: "Search and Chat", Icon: MessagesSquare, paths: ["/assistant"] },
  { id: "portfolio", href: "/portfolio", label: "Portfolio", Icon: BriefcaseBusiness, paths: ["/portfolio"] },
  { id: "workspace", href: "/my-workspace", label: "My Workspace", Icon: Layers3, paths: ["/my-workspace", "/workspace", "/plans", "/documents", "/sandbox", "/extensions"] },
  { id: "browse", href: "/browse", label: "Browse", Icon: Compass, paths: ["/browse"] },
  { id: "explore", href: "/explore", label: "Explore", Icon: MapPinned, paths: ["/explore"] },
  { id: "workbench", href: "/workbench", label: "Data Workbench", Icon: ChartColumn, paths: ["/workbench"] },
];

/* The landing page belongs to none; the logo leads back to it. */
function useCurrent() {
  const pathname = usePathname();
  return links.find(({ paths }) => paths.some((path) => pathname === path || pathname.startsWith(`${path}/`)))?.id ?? null;
}

function Links({ onNavigate }: { onNavigate: () => void }) {
  return <LinkList current={useCurrent()} onNavigate={onNavigate} />;
}

function LinkList({ current, onNavigate }: { current: string | null; onNavigate: () => void }) {
  return (
    <>
      {links.map(({ id, href, label, Icon }) => (
        <li key={id}>
          <Link href={href} aria-current={id === current ? "page" : undefined} onClick={onNavigate}>
            <Icon aria-hidden="true" /> {label}
          </Link>
        </li>
      ))}
    </>
  );
}

export function SiteNavigation() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const ToggleIcon = open ? X : Menu;

  return (
    <div
      className="site-nav-menu"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape") return;
        setOpen(false);
        toggle.current?.focus();
      }}
    >
      <button
        className="site-nav-toggle"
        type="button"
        ref={toggle}
        aria-expanded={open}
        aria-controls="site-nav-features"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((current) => !current)}
      >
        <ToggleIcon aria-hidden="true" />
      </button>
      <ul className="site-nav-features" id="site-nav-features" data-open={open}>
        <Suspense fallback={<LinkList current={null} onNavigate={() => setOpen(false)} />}>
          <Links onNavigate={() => setOpen(false)} />
        </Suspense>
      </ul>
    </div>
  );
}
