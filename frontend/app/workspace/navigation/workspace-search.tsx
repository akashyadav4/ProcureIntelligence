"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpRight, ClipboardList, Folder, Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Project } from "../workspace";

export function WorkspaceSearch({ projects, preview }: {
  projects: Project[];
  preview?: { project: Omit<Project, "id">; open: (packageId?: string) => void };
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  const searchTerms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const availableProjects = preview ? [...projects, { ...preview.project, id: undefined }] : projects;
  const entries = availableProjects.filter((project) => !project.archived).flatMap((project) => {
    const href = project.id ? `/workspace?project=${encodeURIComponent(project.id)}` : undefined;
    return [
      { id: project.id ?? "preview", name: project.name, context: [project.country, project.reference].filter(Boolean).join(" · ") || "Project",
        keywords: "", href, packageId: undefined },
      ...project.packages.map((item) => ({
        id: `${project.id}/${item.id}`, name: item.name, context: project.name,
        keywords: [project.reference, project.country, item.category].join(" "),
        href: href ? `${href}&package=${encodeURIComponent(item.id)}` : undefined, packageId: item.id,
      })),
    ];
  }).filter((item) => {
    const text = `${item.name} ${item.context} ${item.keywords}`.toLowerCase();
    return searchTerms.every((term) => text.includes(term));
  }).slice(0, 10);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger aria-label="Search projects and packages" className="workspace-global-search"><Search size={16} aria-hidden="true" /><span>Search projects and packages</span><kbd>⌘ K</kbd></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="workspace-search-overlay" />
        <Dialog.Content className="workspace-search-dialog">
          <Dialog.Title className="sr-only">Search workspace</Dialog.Title>
          <Dialog.Description className="sr-only">Find a project or package by name, country, or project ID.</Dialog.Description>
          <div className="workspace-search-input">
            <Search size={19} aria-hidden="true" />
            <input autoFocus type="search" placeholder="Find a project or package…" aria-label="Search workspace"
              value={query} onChange={(event) => setQuery(event.target.value)} />
            <Dialog.Close aria-label="Close search"><X size={18} /></Dialog.Close>
          </div>
          <div className="workspace-search-results">
            {entries.length ? <ul>{entries.map((item) => {
              const label = <>
                {item.packageId ? <ClipboardList size={18} aria-hidden="true" /> : <Folder size={18} aria-hidden="true" />}
                <span><strong>{item.name}</strong><small>{item.context}</small></span><ArrowUpRight size={15} aria-hidden="true" />
              </>;
              return <li key={item.id}>
                <Dialog.Close asChild>
                  {item.href ? <Link href={item.href}>{label}</Link>
                    : <button type="button" onClick={() => preview?.open(item.packageId)}>{label}</button>}
                </Dialog.Close>
              </li>;
            })}</ul> : <p>{searchTerms.length ? "No matching projects or packages." : "Add a project to start your workspace."}</p>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
