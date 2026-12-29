"use client";

import { Archive, ArrowRight, CalendarDays, FolderOpen, MoreHorizontal, Pencil, Star, Undo2 } from "lucide-react";
import Link from "next/link";
import { formatDate, type CatalogProject } from "../monitoring/monitoring-data";
import { projectClosesSoon, type ProjectCardWork } from "./project-card-data";
import type { Project } from "../workspace-projects";

const monthName = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

export function ProjectCard({ project, catalogProject, today, work, onPin, onArchive, onRename }: {
  project: Project;
  catalogProject?: CatalogProject;
  today: string;
  work: ProjectCardWork;
  onPin: () => void;
  onArchive: () => void;
  onRename: () => void;
}) {
  const menuId = `project-menu-${project.id}`;
  const titleId = `project-card-title-${project.id}`;
  const statusId = `project-card-status-${project.id}`;
  const dateId = `project-card-date-${project.id}`;
  const details = catalogProject ?? (project.catalog?.projectId === project.reference ? project.catalog : undefined);
  const active = details?.packages.active;
  const packageCount = active === undefined ? project.packages.length : active;
  const packageLabel = active === undefined ? (project.monitoring ? "draft package" : "package") : "active package";
  // A card that asks for attention still says how many packages are active.
  const location = [project.country || details?.country.name, details?.projectId || project.reference,
    work.attention > 0 && active !== undefined && `${active} active package${active === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
  const closingDate = details?.closingDate?.slice(0, 10);
  const next = work.next && Number.isFinite(Date.parse(work.next.date)) ? work.next : undefined;
  const showClosing = closingDate && closingDate >= today && Number.isFinite(Date.parse(closingDate))
    && (!next || (projectClosesSoon(closingDate, today) && closingDate <= next.date));
  const date = showClosing ? closingDate : next?.date;
  const dateLabel = showClosing ? "Project closing"
    : next?.label === "Contract signed" ? "Contract signing" : next?.label;
  const attention = work.attention > 0;
  const status = attention
    ? `${work.unchecked ? "At least " : ""}${work.attention} ${work.attention === 1 ? "package needs" : "packages need"} attention`
    : active !== undefined || !project.monitoring || packageCount > 0
      ? `${packageCount} ${packageLabel}${packageCount === 1 ? "" : "s"}`
      : undefined;

  return (
    <article className="project-card">
      <div className="project-card-menu">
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
      <Link href={`/workspace?project=${encodeURIComponent(project.id)}`} className="project-card-open"
        aria-labelledby={titleId} aria-describedby={status ? `${statusId} ${dateId}` : dateId}>
        <div className="project-card-header">
          <span className="project-card-badge" aria-hidden="true"><FolderOpen size={18} /></span>
          <h2 id={titleId}>{project.name}</h2>
          {(location || project.pinned) && <p className="project-card-location">
            {location && <span>{location}</span>}
            {project.pinned && <Star className="project-pin" size={14} fill="currentColor" aria-label="Pinned" />}
          </p>}
          {status && <p id={statusId} className="project-card-status" data-attention={attention}>
            {status}
          </p>}
        </div>
        <div className="project-card-bottom">
          <div className="project-card-schedule" id={dateId}>
            {date ? <>
              <time className="project-card-date" dateTime={date} aria-hidden="true">
                <span>{monthName.format(Date.parse(date))}</span>
                {new Date(Date.parse(date)).getUTCDate()}
              </time>
              <div className="project-card-date-detail">
                <strong>{dateLabel}</strong>
                <span>{showClosing ? "" : "Next milestone · "}{formatDate(date)}</span>
              </div>
            </> : <>
              <CalendarDays className="project-card-date-empty" size={20} aria-hidden="true" />
              <span>No upcoming date on record</span>
            </>}
          </div>
          <span className="project-card-arrow" aria-hidden="true"><ArrowRight size={16} /></span>
        </div>
      </Link>
    </article>
  );
}
