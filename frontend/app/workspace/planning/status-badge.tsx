import { Check, Circle, CircleDot, Eye, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./planning.module.css";

const icons = { in_progress: CircleDot, in_review: Eye, signed: Check, low: Circle, medium: Info, high: TriangleAlert, suggested: Info };

/** A state in words, with its own icon shape, so it never depends on colour alone. */
export function StatusBadge({ tone, children }: { tone: keyof typeof icons; children: ReactNode }) {
  const Icon = icons[tone];
  return <span className={styles.badge} data-tone={tone}><Icon size={14} aria-hidden="true" />{children}</span>;
}
