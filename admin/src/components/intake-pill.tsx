"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { call } from "@/lib/api/client";
import type { IntakeState } from "@/lib/api/data";
import { cn } from "@/lib/utils";

/** The state of data intake in the top bar of the admin pages (not the Flow page), linking to Connectors where it is switched. It reads the
 * same state the intake switch does and says nothing if the backend does not answer. Its re-reads carry the poll header, so they do not
 * count as someone using the app: the backend holds background jobs back while a person is active, and this would keep them waiting. */
export function IntakePill() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => call<IntakeState>("/data/intake", { headers: { "X-Procintel-Poll": "1" } }).then((s) => { if (alive) setOn(s.on); }).catch(() => { if (alive) setOn(null); });
    const first = setTimeout(load, 0);
    const t = setInterval(() => { if (!document.hidden) load(); }, 15000);
    return () => { alive = false; clearTimeout(first); clearInterval(t); };
  }, []);
  if (on === null) return null;
  return (
    <Link href="/pipeline" title="Data intake: open Connectors"
      className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold transition-opacity hover:opacity-80",
        on ? "bg-risk-low-soft text-risk-low" : "bg-risk-high-soft text-risk-high")}>
      <span className={cn("size-1.5 rounded-full", on ? "bg-risk-low" : "bg-risk-high")} aria-hidden />
      Data intake {on ? "on" : "off"}
    </Link>
  );
}
