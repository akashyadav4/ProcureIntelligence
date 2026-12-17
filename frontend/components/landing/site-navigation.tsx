"use client";

import { FolderKanban, House, Menu, MessageSquareText, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";

const links = [
  { href: "/", label: "Home", Icon: House },
  { href: "/workspace?view=all", label: "My Projects", Icon: FolderKanban },
  { href: "/workspace?view=chats", label: "Ask Prism", Icon: MessageSquareText },
];

export function SiteNavigation() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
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
        {links.map(({ href, label, Icon }) => (
          <li key={href}>
            <Link href={href} aria-current={href === pathname ? "page" : undefined} onClick={() => setOpen(false)}>
              <Icon aria-hidden="true" /> {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
