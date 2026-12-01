"use client";

import { usePathname, useRouter } from "next/navigation";
import { concepts } from "@/components/hero/concepts";

export function HeroPicker() {
  const pathname = usePathname();
  const router = useRouter();
  const selected = pathname === "/hero" ? "/hero/signal" : pathname;

  return (
    <select
      aria-label="Hero section"
      className="hero-picker"
      value={selected.startsWith("/hero/") ? selected : ""}
      onChange={(event) => router.push(event.target.value)}
    >
      <option value="" disabled>Hero section</option>
      {Object.entries(concepts).map(([id, concept]) => (
        <option key={id} value={`/hero/${id}`}>{concept.title}</option>
      ))}
    </select>
  );
}
