"use client";

import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { PackageStepCounts } from "../packages/package-next-steps";
import { attentionPage, attentionQuery, attentionTypes, attentionUrl, readAttentionFilters, type AttentionFilters, type AttentionPackage } from "./home-attention-data";

export function AttentionRows({ rows, packageUrl }: {
  rows: AttentionPackage[];
  packageUrl: (projectId: string, packageId: string) => string;
}) {
  return <ul className="workspace-home-list">
    {rows.map(({ project, item, attentionCount, verifyCount }) => <li key={`${project.id}/${item.id}`}>
      <Link className="workspace-home-row" href={packageUrl(project.id, item.id)}>
        <span className="workspace-home-package">
          <strong>{item.name}</strong>
          <span>{[project.name, item.category].filter(Boolean).join(" · ")}</span>
        </span>
        <PackageStepCounts attentionCount={attentionCount} verifyCount={verifyCount} />
        <ChevronRight size={16} className="workspace-home-arrow" aria-hidden="true" />
      </Link>
    </li>)}
  </ul>;
}

export function FullAttentionList({ rows, projects, packageUrl, checks, pending }: {
  rows: AttentionPackage[];
  projects: AttentionPackage["project"][];
  packageUrl: (projectId: string, packageId: string) => string;
  checks: ReactNode;
  pending: boolean;
}) {
  const params = useSearchParams();
  const status = useRef<HTMLParagraphElement>(null);
  const filters = readAttentionFilters(params);
  const page = attentionPage(rows, filters);
  const returnQuery = attentionQuery({ ...filters, page: page.page });
  const hasFilters = !!(filters.projectId || filters.type);

  function changeFilters(change: Partial<AttentionFilters>) {
    window.history.pushState(null, "", attentionUrl({ ...filters, ...change, page: 1 }));
  }

  return <section className="workspace-home-section workspace-attention-full" id="attention-list" aria-labelledby="attention-title" tabIndex={-1}>
    <Link className="workspace-attention-link" href="/workspace?view=home#workspace-main"><ArrowLeft size={16} aria-hidden="true" /> Back to Home</Link>
    <h1 className="workspace-attention-title" id="attention-title">Packages that need your attention</h1>
    <div className="workspace-attention-filters">
      <label>Project
        <select value={filters.projectId} onChange={(event) => changeFilters({ projectId: event.target.value })}>
          <option value="">All projects</option>
          {filters.projectId && !projects.some(({ id }) => id === filters.projectId) &&
            <option value={filters.projectId}>Unavailable project</option>}
          {projects.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
        </select>
      </label>
      <label>Next Steps type
        <select value={filters.type} onChange={(event) => changeFilters({ type: event.target.value as AttentionFilters["type"] })}>
          <option value="">All types</option>
          {Object.entries(attentionTypes).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </label>
      {hasFilters && <Button type="button" variant="outline" onClick={() => {
        changeFilters({ projectId: "", type: "" });
        status.current?.focus();
      }}>Clear filters</Button>}
    </div>
    <p className="workspace-attention-range" ref={status} role="status" tabIndex={-1}>
      {page.total > 0
        ? `${page.start + 1}–${page.end} of ${page.total} ${page.total === 1 ? "package" : "packages"}`
        : hasFilters && !pending ? "No packages match these filters."
          : !pending ? "No tracked packages need attention." : ""}
    </p>
    {page.total > 0 && <AttentionRows rows={page.rows} packageUrl={(projectId, packageId) => `${packageUrl(projectId, packageId)}&${returnQuery}`} />}
    {page.lastPage > 1 && <nav className="workspace-attention-pages" aria-label="Attention list pages">
      {page.page > 1 && <Button asChild variant="outline"><Link href={attentionUrl({ ...filters, page: page.page - 1 })}
        scroll={false} onNavigate={() => status.current?.focus()}><ChevronLeft aria-hidden="true" /> Previous</Link></Button>}
      {page.page < page.lastPage && <Button asChild variant="outline"><Link href={attentionUrl({ ...filters, page: page.page + 1 })}
        scroll={false} onNavigate={() => status.current?.focus()}>Next <ChevronRight aria-hidden="true" /></Link></Button>}
    </nav>}
    {checks}
  </section>;
}
