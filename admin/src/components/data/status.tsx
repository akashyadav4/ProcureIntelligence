import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Health } from "@/lib/api/data";

// One look per health state, in the app's own risk colors, so a state reads the same on every Data page.
export const HEALTH: Record<string, { label: string; dot: string; badge: string; border: string }> = {
  ok:      { label: "ok",          dot: "bg-risk-low",    badge: "bg-risk-low-soft text-risk-low",       border: "border-risk-low" },
  warn:    { label: "attention",   dot: "bg-risk-medium", badge: "bg-risk-medium-soft text-risk-medium", border: "border-risk-medium" },
  fail:    { label: "failing",     dot: "bg-risk-high",   badge: "bg-risk-high-soft text-risk-high",     border: "border-risk-high" },
  running: { label: "running",     dot: "bg-brand-2 animate-pulse", badge: "bg-brand-soft text-brand", border: "border-brand-2" },
  unknown: { label: "not checked", dot: "bg-ink-muted",   badge: "bg-subtle text-ink-muted",             border: "border-line" },
  off:     { label: "not set up",  dot: "bg-line",        badge: "bg-subtle text-ink-muted",             border: "border-line border-dashed" },
  planned: { label: "planned",     dot: "bg-line",        badge: "bg-subtle text-ink-muted",             border: "border-line border-dashed" },
};

export function healthOf(s: string) {
  return HEALTH[s] ?? HEALTH.unknown;
}

export function StatusBadge({ status, label, className }: { status: Health | string; label?: string; className?: string }) {
  const h = healthOf(status);
  return (
    <Badge variant="outline" className={cn("gap-1.5 border-transparent font-normal", h.badge, className)}>
      <span className={cn("size-1.5 rounded-full", h.dot)} aria-hidden />
      {label ?? h.label}
    </Badge>
  );
}

/** "3 min ago" style time for a backend timestamp (ISO, with or without Z: the backend writes UTC). */
export function ago(iso: string | null | undefined): string {
  if (!iso) return "never";
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso.replace(" ", "T")}Z`);
  if (Number.isNaN(t)) return iso;
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return `${Math.max(s, 0)} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
