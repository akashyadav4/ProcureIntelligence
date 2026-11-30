"use client";

import { CalendarRange, FileText, Layers3, LibraryBig, Menu, X } from "lucide-react";
import { useRef, useState } from "react";

const featureLinks = [
  { id: "example", label: "Comparisons", Icon: Layers3 },
  { id: "procurement-timeline", label: "Timelines", Icon: CalendarRange },
  { id: "project-lessons", label: "Lessons", Icon: LibraryBig },
  { id: "planning-brief", label: "Planning brief", Icon: FileText },
];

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
        {featureLinks.map(({ id, label, Icon }) => (
          <li key={id}>
            <a href={`/#${id}`} onClick={() => setOpen(false)}>
              <Icon aria-hidden="true" /> {label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
