"use client";

import { Archive, ArrowRight, ClipboardList, Folder, MoreHorizontal, Pencil, Star, Undo2 } from "lucide-react";
import Link from "next/link";
import { formatDate, formatUsd, type CatalogProject } from "./monitoring-data";
import type { Project } from "./workspace";

const sampleProjectDetails = {
  projectId: "RRIP-01",
  country: { name: "Bangladesh", region: "South Asia" },
  commitmentUsd: 48_000_000,
  approvedOn: "2025-11-18",
  closingDate: "2030-06-30",
  lendingInstrument: "Investment Project Financing",
};

export function ProjectCard({ project, catalogProject, onPin, onArchive, onRename }: {
  project: Project;
  catalogProject?: CatalogProject;
  onPin: () => void;
  onArchive: () => void;
  onRename: () => void;
}) {
  const menuId = `project-menu-${project.id}`;
  const linkedDetails = catalogProject ?? (project.catalog?.projectId === project.reference ? project.catalog : undefined);
  const details = linkedDetails ?? (project.sample ? {
    ...sampleProjectDetails,
    projectId: project.reference || sampleProjectDetails.projectId,
    packages: { active: project.packages.length, finished: 0, stale: 0, replaced: 0 },
  } : undefined);
  const needsDetails = project.packages.filter((item) => !item.method || !item.tenderDate).length;
  const conversations = project.packages.filter((item) => item.conversation?.length).length;

  return (
    <article className="project-card" data-catalog={!!details}>
      <div className="project-card-top">
        <span className="project-card-symbol"><Folder size={20} aria-hidden="true" />
          {details && <span>{details.projectId}</span>}
        </span>
        {project.sample && <span className="project-sample-tag">Sample</span>}
        {project.pinned && <Star className="project-pin" size={14} fill="currentColor" aria-label="Pinned" />}
        <button type="button" className="project-menu-trigger" popoverTarget={menuId} aria-label={`Actions for ${project.name}`}>
          <MoreHorizontal size={19} aria-hidden="true" />
        </button>
        <div id={menuId} popover="auto" className="project-action-menu" onToggle={(event) => {
          if (event.newState !== "open") return;
          const menu = event.currentTarget;
          const trigger = menu.previousElementSibling?.getBoundingClientRect();
          if (trigger) {
            menu.style.top = `${Math.min(trigger.bottom + 4, window.innerHeight - menu.offsetHeight - 12)}px`;
            menu.style.left = `${Math.max(12, trigger.right - menu.offsetWidth)}px`;
          }
        }}>
          <button type="button" onClick={(event) => { event.currentTarget.parentElement?.hidePopover(); onPin(); }}><Star size={16} />{project.pinned ? "Unpin project" : "Pin project"}</button>
          <button type="button" onClick={(event) => { event.currentTarget.parentElement?.hidePopover(); onRename(); }}><Pencil size={16} />Edit project details</button>
          <button type="button" onClick={(event) => { event.currentTarget.parentElement?.hidePopover(); onArchive(); }}>
            {project.archived ? <Undo2 size={16} /> : <Archive size={16} />}{project.archived ? "Restore project" : "Archive project"}
          </button>
        </div>
      </div>
      <Link href={`/workspace?project=${encodeURIComponent(project.id)}`} className="project-card-open">
        <div className="project-card-identity">
          <h2>{project.name}</h2>
          <p className="project-card-location">{details
            ? <>
                <strong>{project.country || details.country.name}</strong>
                {(!project.sample || !project.country || project.country === details.country.name) && <span>{details.country.region}</span>}
              </>
            : [project.country, project.reference].filter(Boolean).join(" · ") || "Project workspace"}
          </p>
        </div>
        {details && <div className="project-card-facts">
          <dl className="project-card-metrics">
            <div><dt>Active packages</dt><dd>{details.packages.active}</dd></div>
            <div><dt>Commitment</dt><dd>{formatUsd(details.commitmentUsd)}</dd></div>
          </dl>
          <p className="project-card-package-counts">
            <span>{details.packages.finished} finished</span>
            <span>{details.packages.stale} stale</span>
            <span>{details.packages.replaced} replaced</span>
          </p>
          <dl className="project-card-dates">
            <div><dt>Approved</dt><dd>{formatDate(details.approvedOn)}</dd></div>
            <div><dt>Closing date</dt><dd>{formatDate(details.closingDate)}</dd></div>
            <div><dt>Lending instrument</dt><dd>{details.lendingInstrument || "Not reported"}</dd></div>
          </dl>
        </div>}
        {(!details || (linkedDetails && project.packages.length > 0)) && <div className="project-card-package-preview">
          {project.packages.length ? project.packages.slice(0, 2).map((item) => (
            <div key={item.id}><ClipboardList size={14} aria-hidden="true" /><span>{item.name}</span>
              <span className={item.method && item.tenderDate ? "package-dot" : "package-dot package-dot-incomplete"}
                aria-label={item.method && item.tenderDate ? "Details complete" : "Needs details"} />
            </div>
          )) : <p>{project.monitoring ? "View live procurement packages." : "Add your first package to start planning."}</p>}
        </div>}
        <div className="project-card-bottom">
          <span>{project.monitoring ? "Linked project" : `${project.packages.length} ${project.packages.length === 1 ? "package" : "packages"}`}</span>
          <span className={needsDetails ? "project-card-attention" : "project-card-activity"}>
            {needsDetails ? `${needsDetails} to complete` : conversations ? `${conversations} with conversations` : "Open project"}
            <ArrowRight size={14} aria-hidden="true" />
          </span>
        </div>
      </Link>
    </article>
  );
}
