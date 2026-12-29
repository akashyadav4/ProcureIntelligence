"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { codeLabel, planningUrl, roles, sectors } from "@/app/workspace/planning/plan-data";
import { createPlan } from "@/app/workspace/planning/use-plans";
import type { CatalogProject } from "@/app/workspace/monitoring/monitoring-data";
import { useDemoProfile } from "@/app/workspace/demo-account/demo-storage";
import { useSavedProjects } from "@/app/workspace/use-saved-projects";
import { addCatalogProject } from "@/app/workspace/workspace-projects";
import { useApi } from "@/lib/api-client";
import { catalogSchema, catalogUrl } from "../../shared/contract";
import { Choices, Field, FieldError, Guide, StepForm, type GuideStep } from "../../shared/guide";
import styles from "../../shared/spaces.module.css";
import { PageHead, Pending } from "../../shared/ui";
import { planUrl } from "../phases";

/** Three questions, then the plan opens with its four phases. A project page fills in the first one. */
export function NewPlan() {
  const router = useRouter();
  const { data, error, retry } = useApi(catalogUrl, catalogSchema);
  const wanted = useSearchParams().get("project");
  const saved = useSavedProjects();
  // Until the profile is here, nobody knows which projects are already added.
  const ready = !!useDemoProfile();
  const savedId = saved.get(wanted ?? "");
  const [asked, setStep] = useState(wanted ? "details" : "project");
  const [moved, setMoved] = useState(false);
  const [words, setWords] = useState("");
  const [chosen, setProject] = useState<CatalogProject>();
  const [name, setName] = useState("");
  const [sector, setSector] = useState("");
  const [role, setRole] = useState("");

  const project = chosen ?? data?.projects.find(({ projectId }) => projectId === wanted);
  // Nothing else can be answered without a project, so an unknown one leads back to the first question.
  const step = !project && (data || error) ? "project" : asked;

  const go = (id: string) => { setMoved(true); setStep(id); };
  const steps: GuideStep[] = [
    { id: "project", name: "Project", done: !!project, answer: project?.name },
    { id: "details", name: "Plan details", done: !!name.trim() && !!sector, answer: [name.trim(), sector && codeLabel(sector)].filter(Boolean).join(", "), closed: !project },
    { id: "role", name: "Your role", done: !!role, answer: role && codeLabel(role), closed: !project || !name.trim() || !sector },
  ];
  const found = data?.projects.filter((item) => `${item.projectId} ${item.name} ${item.country.name}`.toLowerCase().includes(words.trim().toLowerCase())) ?? [];
  const shown = found.slice(0, 8);

  async function start() {
    if (!project) return go("project");
    if (!role) throw new FieldError("plan-role", "Choose your role.");
    const plan = await createPlan({ project_id: project.projectId, name: name.trim(), country: project.country.code, sector, user_role: role });
    // The plan is saved by now, so a project that cannot join My Workspace does not hold it up.
    try { if (ready && !saved.has(project.projectId)) addCatalogProject(project); } catch { /* The Projects page offers it again. */ }
    router.push(planUrl(plan.id));
  }

  return <>
    <PageHead title="Start a plan" back={savedId ? { href: planningUrl(savedId), label: "Back to the project" } : { href: "/plans", label: "All plans" }} />
    <Guide title="Your new plan" steps={steps} current={step} onStep={go}>
      {step === "project" ? <StepForm key="project" moved={moved} title="Which project is this plan for?" intro="PRISM uses the project to find similar tenders." onNext={() => {
        if (!project) throw new FieldError(shown.length ? "plan-project" : "plan-project-search", "Choose a project.");
        go("details");
      }}>
        {!data ? <Pending what="projects" error={error} retry={retry} /> : <>
          <Field id="plan-project-search" label="Find a project" hint="Type a name, a country or a project ID.">
            {(props) => <input {...props} type="search" value={words} onChange={(event) => setWords(event.target.value)} />}
          </Field>
          {shown.length ? <Choices id="plan-project" legend="Projects" options={shown.map((item) => ({ value: item.projectId, label: item.name, detail: `${item.projectId}, ${item.country.name}` }))}
            value={project ? [project.projectId] : []} onChange={([id]) => setProject(data.projects.find(({ projectId }) => projectId === id))} />
            : <p role="status" className={styles.muted}>No projects match.</p>}
          {found.length > shown.length ? <p className={styles.muted}>Showing 8 of {found.length} projects. Type more to narrow the list.</p> : null}
        </>}
      </StepForm> : null}

      {step === "details" ? <StepForm key="details" moved={moved} title="What will you buy?" onBack={() => go("project")} onNext={() => {
        if (!name.trim()) throw new FieldError("plan-name", "Enter a plan name.");
        if (!sector) throw new FieldError("plan-sector", "Choose a sector.");
        go("role");
      }}>
        <Field id="plan-name" label="Plan name">{(props) => <input {...props} value={name} maxLength={150} onChange={(event) => setName(event.target.value)} />}</Field>
        <Choices id="plan-sector" legend="Sector" columns options={sectors.map((code) => ({ value: code, label: codeLabel(code) }))} value={sector ? [sector] : []} onChange={([code]) => setSector(code)} />
      </StepForm> : null}

      {step === "role" ? <StepForm key="role" moved={moved} title="What is your role?" next="Start plan" onBack={() => go("details")} onNext={start}>
        <Choices id="plan-role" legend="Your role" hideLegend options={roles.map((code) => ({ value: code, label: codeLabel(code) }))} value={role ? [role] : []} onChange={([code]) => setRole(code)} />
      </StepForm> : null}
    </Guide>
  </>;
}
