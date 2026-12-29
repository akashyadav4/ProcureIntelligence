"use client";

import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useDemoProfile } from "@/app/workspace/demo-account/demo-storage";
import { countryName, formatDate, projectMatches } from "@/app/workspace/monitoring/monitoring-data";
import { projectUrl } from "@/app/workspace/pixie/companion-navigation";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { useSavedProjects } from "@/app/workspace/use-saved-projects";
import { addCatalogProject } from "@/app/workspace/workspace-projects";
import { messageOf, useApi } from "@/lib/api-client";
import { catalogSchema, catalogUrl } from "../shared/contract";
import styles from "../shared/spaces.module.css";
import { BackLink, Card, DataTable, PageHead, PageTabs, Pending } from "../shared/ui";
import own from "./browse.module.css";
import { browseUrl, groupBy, ways, type BrowseProject, type Way } from "./groups";

const names = Object.keys(ways) as Way[];
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** Every project the person can see, as one list or by sector, theme, region or country. */
export function Browse() {
  const params = useSearchParams();
  const way = names.find((name) => name === params.get("by"));
  const inside = way && params.get("in");
  const { data, error, retry } = useApi(catalogUrl, catalogSchema);
  const groups = way && data ? groupBy(way, data.projects) : [];
  return <>
    <PageHead title="Browse" intro="All the projects you can see. Add one to My Workspace to plan it and follow its packages." />
    <PageTabs label="Browse by" current={way ?? "project"} tabs={[{ id: "project", label: "Project", href: browseUrl() }, ...names.map((id) => ({ id, label: ways[id].label, href: browseUrl(id) }))]} />
    {!data ? <Pending what="projects" error={error} retry={retry} />
      : !way ? <Projects title="All projects" projects={data.projects} />
      : inside ? <><BackLink href={browseUrl(way)} label={ways[way].many} /><Projects key={inside} title={inside} projects={groups.find(({ name }) => name === inside)?.items ?? []} /></>
      : <ul className={own.groups} aria-label={ways[way].many}>{groups.map(({ name, items }) => <li key={name}><Link href={browseUrl(way, name)}>
          <span><strong>{name}</strong><span className={styles.muted}>{some(items.length, "project")}</span></span><ChevronRight size={20} aria-hidden="true" />
        </Link></li>)}</ul>}
  </>;
}

function Projects({ title, projects }: { title: string; projects: BrowseProject[] }) {
  const saved = useSavedProjects();
  // Until the profile is here, nobody knows which projects are already added.
  const ready = !!useDemoProfile();
  const [words, setWords] = useState("");
  const [message, setMessage] = useState<{ text: string; failed?: boolean }>();
  const found = projects.filter((project) => projectMatches(project, words));
  function add(project: BrowseProject) {
    try {
      setMessage({ text: `${addCatalogProject(project)} is now in My Workspace.` });
    } catch (error) {
      setMessage({ text: messageOf(error), failed: true });
    }
  }
  return (
    <Card title={title} action={<input type="search" className="w-full! sm:w-72!" aria-label={`Search in ${title}`} placeholder="Name, country or project ID" value={words} onChange={(event) => setWords(event.target.value)} />}>
      <p role="status" className={message && !message.failed ? `${styles.saved} mb-3` : "sr-only"}>{message && !message.failed ? message.text : some(found.length, "project")}</p>
      {message?.failed ? <p role="alert" className={`${styles.error} mb-3`}>{message.text}</p> : null}
      {found.length ? <DataTable caption={title} rows={found} rowKey={({ projectId }) => projectId} columns={[
        { label: "Project", cell: ({ projectId, name }) => { const id = saved.get(projectId); return <>{id ? <Link href={projectUrl(id)}>{name}</Link> : <span className="font-semibold">{name}</span>}<small className="mono">{projectId}</small></>; } },
        { label: "Country", cell: ({ country }) => <>{countryName(country.code) || country.name}<small>{country.region}</small></> },
        { label: "Sector", cell: ({ sector }) => (sector ? codeLabel(sector) : <span className={styles.muted}>Not reported</span>) },
        { label: "Status", cell: ({ status }) => status },
        { label: "Closing date", cell: ({ closingDate }) => formatDate(closingDate) },
        { label: "Active packages", number: true, cell: ({ packages }) => packages.active },
        { label: "My Workspace", cell: (project) => (saved.has(project.projectId) ? <span className={styles.muted}>Added</span>
          : !ready ? <span className={styles.muted}>Loading…</span>
          : <Button type="button" variant="outline" aria-label={`Add ${project.name} to My Workspace`} onClick={() => add(project)}><Plus aria-hidden="true" />Add</Button>) },
      ]} /> : <p className={styles.muted}>{words ? "No projects match. Try other words." : "No projects here."}</p>}
    </Card>
  );
}
