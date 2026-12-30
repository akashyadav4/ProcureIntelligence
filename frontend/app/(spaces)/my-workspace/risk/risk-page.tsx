"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { levels } from "../../shared/risk-causes";
import { ProjectStats, RiskLevels, RiskNote } from "../../shared/risk-levels";
import styles from "../../shared/spaces.module.css";
import { Card, PageHead, Pending } from "../../shared/ui";
import { useMyRisks } from "../../shared/use-my-risks";

/** The risks of the person's projects by level, what causes them, and the figures of each project. */
export function RiskPage() {
  const router = useRouter();
  const asked = useSearchParams().get("level");
  const level = levels.find((item) => item === asked);
  const { projects, all, homes, error, retry } = useMyRisks();
  return <>
    <PageHead title="My risk" intro="How your projects are rated, what puts them at risk, and what to check first." back={{ href: "/my-workspace", label: "Overview" }} />
    {!projects ? <Pending what="risks" error={error} retry={retry} /> : <div className={styles.stack}>
      {all && projects.length ? <p className={styles.muted}>You have not added a project to your workspace yet, so this shows every project.</p> : null}
      <RiskLevels projects={projects} homes={homes} level={level} onLevel={(next) => router.replace(`/my-workspace/risk?level=${next}`, { scroll: false })} />
      {projects.map((project) => {
        const home = homes.get(project.project_id);
        return <Card key={project.project_id} title={project.name} action={home ? <Link className={styles.link} href={home}>Open project</Link> : null}>
          <p className={`${styles.muted} -mt-3 mb-4`}>{[project.country, project.project_id].filter(Boolean).join(", ")}</p>
          <ProjectStats project={project} rated={projects.length === 1} />
        </Card>;
      })}
      <RiskNote />
    </div>}
  </>;
}
