"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useProjects } from "@/app/workspace/home/use-continue-working";
import { countryName } from "@/app/workspace/monitoring/monitoring-data";
import { planListSchema, planningUrl, planSteps, statusLabels, stepLabels, type PlanSummary } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { usePlanData } from "@/app/workspace/planning/use-plans";
import { useApi } from "@/lib/api-client";
import { catalogSchema, catalogUrl } from "../shared/contract";
import { Field } from "../shared/guide";
import styles from "../shared/spaces.module.css";
import { Card, DataTable, DateText, PageHead, Pending } from "../shared/ui";
import { plansUrl, planUrl } from "./phases";
import { PlanAnalysis } from "./plan-analysis";

/** The published procurement plans of one project at a time, analysed. New plans are off for now. */
export function Plans() {
  const { data, error, retry } = useApi(catalogUrl, catalogSchema);
  const homes = new Map(useProjects().filter(({ archived }) => !archived).flatMap(({ reference, id }) => (reference ? [[reference, id] as const] : [])));
  const router = useRouter();
  const picked = useSearchParams().get("project");
  const mine = data?.projects.filter(({ projectId }) => homes.has(projectId)) ?? [];
  const asked = data?.projects.find(({ projectId }) => projectId === picked);
  const own = mine.length ? mine : data?.projects ?? [];
  // A link may open a project that is not in the workspace.
  const list = asked && !own.includes(asked) ? [asked, ...own] : own;
  const project = asked ?? list.at(0);
  const home = project && homes.get(project.projectId);

  return <>
    <PageHead title="Procurement plans" intro="What the published plans show: how much is bought, how, and which steps run late." />
    <div className={styles.stack}>
      {!data ? <Pending what="projects" error={error} retry={retry} /> : !project ? <p className={styles.muted}>The backend has no projects yet.</p> : <>
        {list.length > 1 ? <Field id="plan-project" label="Project">{(props) => <select {...props} className="max-w-[40rem]" value={project.projectId} onChange={(event) => router.replace(plansUrl(event.target.value), { scroll: false })}>
          {list.map(({ projectId, name }) => <option key={projectId} value={projectId}>{name} ({projectId})</option>)}
        </select>}</Field> : null}
        <div className={styles.rowApart}>
          <div><h2 className="text-lg font-semibold">{project.name}</h2><p className={styles.muted}>{project.country.name}, {project.projectId}</p></div>
          {home ? <Link className={styles.link} href={planningUrl(home)}>Open project</Link> : null}
        </div>
        <PlanAnalysis key={project.projectId} reference={project.projectId} />
      </>}
      <SavedPlans />
    </div>
  </>;
}

/** Plans that were saved before stay within reach. Without one, nothing shows. */
export function SavedPlans({ reference }: { reference?: string }) {
  const { data } = usePlanData(`/plans?${new URLSearchParams({ view: "all", limit: "100", ...(reference && { project_id: reference }) })}`, planListSchema);
  if (!data?.items.length) return null;
  return <Card title="Saved plans">
    <DataTable<PlanSummary> caption="Saved plans" rows={data.items} rowKey={({ id }) => id} columns={[
      { label: "Plan", cell: (plan) => <Link href={planUrl(plan.id)}>{plan.name}</Link> },
      { label: "Country", cell: (plan) => countryName(plan.country) },
      { label: "Phase", cell: (plan) => `${planSteps.indexOf(plan.step) + 1} of 4: ${stepLabels[plan.step]}` },
      { label: "Status", cell: (plan) => <StatusBadge tone={plan.status}>{statusLabels[plan.status]}</StatusBadge> },
      { label: "Changed", cell: (plan) => <DateText value={plan.updated_at} /> },
    ]} />
  </Card>;
}
