"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { countryName, formatDate } from "@/app/workspace/monitoring/monitoring-data";
import { projectUrl } from "@/app/workspace/pixie/companion-navigation";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { useSavedProjects } from "@/app/workspace/use-saved-projects";
import { mapSchema, useContract } from "../shared/contract";
import styles from "../shared/spaces.module.css";
import { Card, PageHead, Pending } from "../shared/ui";
import own from "./explore.module.css";
import { timeUsed } from "./progress";
import type { Place } from "./project-map";

const ProjectMap = dynamic(() => import("./project-map"), { ssr: false, loading: () => <div role="status" className={own.mapLoading}>Loading map…</div> });
type MapProject = ReturnType<typeof mapSchema.parse>["projects"][number];

/** Where the projects are, and how far each one is. */
export function Explore() {
  const router = useRouter();
  const selected = useSearchParams().get("project") ?? undefined;
  const { data, error, retry } = useContract("geospatial", mapSchema);
  const [country, setCountry] = useState("");
  const [sector, setSector] = useState("");
  const shown = useMemo(() => data?.projects.filter((project) => (!country || project.country.code === country) && (!sector || project.sector === sector)) ?? [], [data, country, sector]);
  const places = useMemo(() => {
    const names = new Map(shown.map(({ projectId, name }) => [projectId, name]));
    return data?.locations.flatMap(({ location_id, project_id, name, latitude, longitude, is_approximate }): Place[] => {
      const project = names.get(project_id);
      return !project || latitude === null || longitude === null ? [] : [{ id: location_id, projectId: project_id, title: name ? `${project}, ${name}` : project, at: [latitude, longitude], approximate: !!is_approximate }];
    }) ?? [];
  }, [data, shown]);
  const select = useCallback((id?: string) => router.replace(id ? `/explore?project=${encodeURIComponent(id)}` : "/explore", { scroll: false }), [router]);
  // A filter can hide the project that was open.
  const chosen = shown.find(({ projectId }) => projectId === selected);
  const countries = [...new Map(data?.projects.map((project) => [project.country.code, countryName(project.country.code) || project.country.name]))].sort(([, a], [, b]) => a.localeCompare(b));
  const sectors = [...new Set(data?.projects.flatMap((project) => project.sector ?? []))].sort();
  const mapped = new Set(places.map(({ projectId }) => projectId));
  const count = shown.filter(({ projectId }) => mapped.has(projectId)).length;

  return <>
    <PageHead title="Explore" intro="Where projects are on the map, and how far each one is. Choose a project to see its progress." />
    {!data ? <Pending what="the map" error={error} retry={retry} /> : <>
      <div className={own.filters} role="group" aria-label="Filters">
        <select aria-label="Country" value={country} onChange={(event) => setCountry(event.target.value)}><option value="">Any country</option>{countries.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select>
        <select aria-label="Sector" value={sector} onChange={(event) => setSector(event.target.value)}><option value="">Any sector</option>{sectors.map((code) => <option key={code} value={code}>{codeLabel(code)}</option>)}</select>
        <p role="status" className={styles.muted}>{count} of {shown.length} projects on the map</p>
      </div>
      <div className={styles.stack}>
        <div className={styles.withSide}>
          <div className="min-w-0">
            <ProjectMap places={places} selected={chosen?.projectId} onSelect={select} />
            <p className={`${styles.muted} mt-2`}>{places.some(({ approximate }) => approximate) ? "A white marker with a dashed edge means the place is approximate. " : ""}Map: <a className={styles.link} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></p>
          </div>
          <section className={styles.panel} aria-label="Projects">
            {shown.length ? <ul className={own.list}>{shown.map(({ projectId, name, country: place }) => <li key={projectId}>
              <button type="button" aria-pressed={projectId === chosen?.projectId} onClick={() => select(projectId === chosen?.projectId ? undefined : projectId)}>
                <strong>{name}</strong><span className={styles.muted}>{countryName(place.code) || place.name}{mapped.has(projectId) ? "" : ". No location reported"}</span>
              </button>
            </li>)}</ul> : <p className={`${styles.muted} p-4`}>No projects match these filters.</p>}
          </section>
        </div>
        {chosen ? <Progress project={chosen} places={places.filter(({ projectId }) => projectId === chosen.projectId)} /> : null}
      </div>
    </>}
  </>;
}

function Progress({ project, places }: { project: MapProject; places: Place[] }) {
  const savedId = useSavedProjects().get(project.projectId);
  const [now] = useState(() => Date.now());
  const used = timeUsed(project.approvedOn, project.closingDate, now);
  const { active, finished } = project.packages;
  return (
    <Card title={project.name} action={savedId ? <Button asChild variant="outline"><Link href={projectUrl(savedId)}>Open project</Link></Button> : <Link className={styles.link} href="/browse">Add it from Browse</Link>}>
      <dl className={own.progress}>
        <div><dt>Progress rating</dt><dd>{project.implementationStatus ?? "Not reported"}{project.latestProgressOn ? <p className={styles.muted}>Reported {formatDate(project.latestProgressOn)}</p> : null}</dd></div>
        <div><dt>Time used</dt><dd>{used === undefined ? "Not known" : <>{used}%<span aria-hidden="true" className={own.meter}><i style={{ width: `${used}%` }} /></span></>}<p className={styles.muted}>{formatDate(project.approvedOn)} to {formatDate(project.closingDate)}</p></dd></div>
        <div><dt>Packages</dt><dd>{finished} finished, {active} active</dd></div>
        <div><dt>Location</dt><dd>{places.length ? `${places.length} on the map${places.some(({ approximate }) => approximate) ? ", approximate" : ""}` : "Not reported"}</dd></div>
      </dl>
    </Card>
  );
}
