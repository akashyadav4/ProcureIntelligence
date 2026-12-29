import { ClipboardCheck } from "lucide-react";
import type { ReactNode } from "react";

export type PlanningProject = { reference: string; name: string };

export function PlanningEmpty({ title, children }: { title: string; children: ReactNode }) {
  return <div className="workspace-empty">
    <span className="workspace-icon"><ClipboardCheck size={24} aria-hidden="true" /></span>
    <h3>{title}</h3>
    <p>{children}</p>
  </div>;
}
