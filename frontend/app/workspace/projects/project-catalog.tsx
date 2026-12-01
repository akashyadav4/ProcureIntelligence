"use client";

import { Plus, Search } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { countryName, projectMatches, type CatalogProject } from "../monitoring/monitoring-data";
import { MonitoringState } from "../monitoring/monitoring-detail";

export function ProjectCatalog({ projects, loadError, retry, references, onAdd, onCreateDraft }: {
  projects: CatalogProject[] | undefined;
  loadError: string | undefined;
  retry: () => void;
  references: string[];
  onAdd: (project: CatalogProject) => void;
  onCreateDraft: () => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string>();
  const [error, setError] = useState("");
  const matches = projects?.filter((entry) => projectMatches(entry, query)) ?? [];
  const project = matches.find((entry) => entry.projectId === selected && !references.includes(entry.projectId));

  return (
    <form className="project-catalog" onSubmit={(event) => {
      event.preventDefault();
      if (!project) return;
      try { onAdd(project); } catch (error) { setError(error instanceof Error ? error.message : "Could not add this project."); }
    }}>
      <label htmlFor={id}>Search projects</label>
      <div className="project-gallery-search"><Search size={17} aria-hidden="true" />
        <input autoFocus id={id} type="search" value={query} onChange={(event) => {
          setQuery(event.target.value);
          setSelected(undefined);
          setError("");
        }} placeholder="Name, country, region, or project ID" />
      </div>
      {!projects ? (
        <MonitoringState resource="projects" retry={retry} error={loadError} />
      ) : matches.length > 0 ? (
        <fieldset className="project-catalog-results">
          <legend className="sr-only">Select a project</legend>
          {matches.map((entry) => {
            const added = references.includes(entry.projectId);
            return <label key={entry.projectId}>
              <input type="radio" name="catalog-project" checked={selected === entry.projectId} disabled={added}
                onChange={() => { setSelected(entry.projectId); setError(""); }} />
              <span><strong>{entry.name}</strong>
                <small>{[countryName(entry.country.code) || entry.country.name, entry.country.region, entry.projectId, entry.status].filter(Boolean).join(" · ")}</small>
                {added && <small className="project-catalog-added">Already added</small>}
              </span>
            </label>;
          })}
        </fieldset>
      ) : <p className="project-catalog-empty" role="status">{query ? "No projects match your search." : "No projects are available."}</p>}
      {error && <p className="workspace-error" role="alert">{error}</p>}
      <div className="workspace-actions">
        <Button type="submit" disabled={!project}><Plus aria-hidden="true" /> Add project</Button>
        <Button type="button" variant="outline" onClick={onCreateDraft}>Create draft project</Button>
      </div>
    </form>
  );
}
