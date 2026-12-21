"use client";

import { usePathname } from "next/navigation";
import { pageFor } from "./page-meta";

/** The heading of an admin page: its own name (not its area's) and one line about it. */
export function PageHeading() {
  const meta = pageFor(usePathname());
  if (!meta) return null;
  return (
    <header className="mb-6">
      <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">{meta.title}</h1>
      <p className="mt-1.5 max-w-3xl text-ink-muted">{meta.description}</p>
      {meta.note && <p className="mt-1 max-w-3xl text-sm text-ink-muted">{meta.note}</p>}
    </header>
  );
}
