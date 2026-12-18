"use client";

import { FolderKanban, House, Menu, MessageSquareText, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";

const links = [
  { id: "home", href: "/workspace/home", label: "Home", Icon: House },
  { id: "projects", href: "/workspace?view=all", label: "My Projects", Icon: FolderKanban },
  { id: "ask", href: "/workspace?view=chats", label: "Ask Prism", Icon: MessageSquareText },
];

/* Which link the page belongs to: /workspace/home is Home, the workspace chats are
   Ask Prism, and the rest of the workspace (projects, packages) is My Projects.
   The landing page marks none; the logo leads back to it. */
function useCurrent() {
  const pathname = usePathname();
  const view = useSearchParams().get("view");
  if (pathname === "/workspace/home") return "home";
  if (pathname !== "/workspace") return null;
  return view === "chats" ? "ask" : "projects";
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
