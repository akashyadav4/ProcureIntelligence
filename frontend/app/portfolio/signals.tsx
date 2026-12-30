import { useState } from "react";
import { AlertCircle, ChevronRight, Info, Search, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { riskDimensionKey } from "./definitions";
import type { PortfolioModel } from "./model";
import dashboard from "@/app/(spaces)/shared/dashboard.module.css"
import styles from "./portfolio.module.css";
import { EmptyState, formatDate, warningLevel, warningLevels } from "./shared";
import type { Detail } from "./types";

function rank(level: string) {
  const index = warningLevels.findIndex((entry) => entry === level);
  return index < 0 ? warningLevels.length : index;
}

export function SignalList({ model, dimension, onInspect }: {
  model: PortfolioModel;
  dimension?: string;
  onInspect: (detail: Detail) => void;
}) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const open = model.activeWarnings
    .filter((warning) => !dimension || riskDimensionKey(warning.dimension) === riskDimensionKey(dimension))
    .sort((a, b) => rank(warningLevel(a)) - rank(warningLevel(b)) || (b.raisedDate ?? "").localeCompare(a.raisedDate ?? "") || a.id.localeCompare(b.id));
  const rows = open.flatMap((warning) => {
    const { project: projectId, activity, contract } = model.warningRefs(warning);
    const project = model.projectById.get(projectId ?? "");
    const affected = model.contractById.get(contract ?? "") ?? model.activityById.get(activity ?? "");
    const keywords = [warning.title, warning.id, warning.dimension, warning.severity, affected?.name, project?.name, project?.country];
    return !search || keywords.join(" ").toLowerCase().includes(search) ? [{ warning, project, affected }] : [];
  });

  return (
    <div className={styles.signalMain}>
      <div className={styles.signalTools}>
        <div className="relative min-w-0 max-w-xs flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" className={styles.searchInput} aria-label="Search unresolved signals" placeholder="Search signals" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {dimension && <Badge variant="secondary">{dimension}</Badge>}
        <span role="status" className="text-sm text-muted-foreground">{search ? `${rows.length} of ${open.length} signals` : "All dates"}</span>
      </div>
      {rows.length ? (
        <div className={styles.signalScroll} role="region" aria-label="Unresolved warning records" tabIndex={0}>
          <ul className={styles.signals}>
            {rows.map(({ warning, project, affected }) => {
              const level = warningLevel(warning);
              const Icon = rank(level) <= 1 ? TriangleAlert : rank(level) <= 3 ? AlertCircle : Info;
              const context = [affected?.name, project?.name].filter(Boolean).join(" · ");
              return (
                <li key={warning.id}>
                  <Button type="button" variant="ghost" className={styles.signalRow} onClick={() => onInspect({ kind: "warning", id: warning.id })}>
                    <span className={cn(dashboard.icon, styles.signalIcon)} data-level={level}><Icon aria-hidden="true" /></span>
                    <span className={styles.signalText}>
                      <strong>{warning.title}</strong>
                      {context && <span className={cn(styles.signalMeta, "truncate")}>{context}</span>}
                      <span className={styles.signalMeta}>{warning.dimension}{warning.raisedDate && <> · <time dateTime={warning.raisedDate}>{formatDate(warning.raisedDate)}</time></>}</span>
                    </span>
                    <Badge variant="secondary" className={styles.severity} data-level={level}>{level}</Badge>
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : <EmptyState>{search ? "No signals match your search." : "No unresolved signals in this view."}</EmptyState>}
    </div>
  );
}
