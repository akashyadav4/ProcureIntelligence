import Link from "next/link";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

/** A dashed card for a page with nothing to show yet: a short chip, what it means, and the one thing that fixes it. */
export function EmptyState({ chip = "No data available", title, children, action, className }: {
  chip?: string;
  title: string;
  children?: React.ReactNode;
  action?: { href: string; label: string };
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border border-dashed border-field-line/60 bg-surface p-6 sm:p-8", className)}>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle px-2.5 py-0.5 text-xs font-semibold text-ink-muted">
        <Inbox className="size-3.5" aria-hidden /> {chip}
      </span>
      <h2 className="mt-3 text-lg font-semibold">{title}</h2>
      {children && <p className="mt-1 max-w-2xl text-sm text-ink-muted">{children}</p>}
      {action && (
        <Link href={action.href} className="mt-4 inline-flex min-h-10 items-center rounded-md bg-brand px-4 text-sm font-semibold text-on-brand transition-opacity hover:opacity-90">
          {action.label}
        </Link>
      )}
    </section>
  );
}
