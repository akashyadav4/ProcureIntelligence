"use client";

import { ArrowRight, FolderOpen } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { countryName, formatDate, type CatalogProject } from "../monitoring/monitoring-data";
import { MonitoringState } from "../monitoring/monitoring-detail";

const SHOWN = 6;

/** The projects PRISM has that are not in this workspace yet. Opening one adds it. */
export function AvailableProjects({ projects, first, error, retry, onOpen }: {
  projects: CatalogProject[] | undefined;
  /** The workspace has no projects of its own, so these are the page. */
  first: boolean;
  error: string | undefined;
  retry: () => void;
  onOpen: (project: CatalogProject) => void;
}) {
  if (projects?.length === 0) return null;
  return (
    <section className="available-projects" aria-labelledby="available-projects">
      <h2 id="available-projects">{first ? "Projects in PRISM" : "More projects in PRISM"}</h2>
      <p>Open a project to add it to your workspace.</p>
      {!projects ? <MonitoringState resource="projects" error={error} retry={retry} /> : <>
        <ul>
          {projects.slice(0, SHOWN).map((project) => <li key={project.projectId}>
            <span className="project-card-badge" aria-hidden="true"><FolderOpen size={18} /></span>
            <div>
              <h3>{project.name}</h3>
              <p>{[countryName(project.country.code) || project.country.name, project.projectId, project.status, project.closingDate && `Closes ${formatDate(project.closingDate)}`].filter(Boolean).join(" · ")}</p>
            </div>
            <Button type="button" variant="outline" aria-label={`Open ${project.name}`} onClick={() => onOpen(project)}>Open <ArrowRight aria-hidden="true" /></Button>
          </li>)}
        </ul>
        {projects.length > SHOWN && <Link className="workspace-attention-link" href="/browse">Browse all {projects.length} projects <ArrowRight size={16} aria-hidden="true" /></Link>}
      </>}
    </section>
  );
}
