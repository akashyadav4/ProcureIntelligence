import { PlanAnalysis } from "@/app/(spaces)/plans/plan-analysis";
import { SavedPlans } from "@/app/(spaces)/plans/plans";
import { PlanningEmpty, type PlanningProject } from "./planning-empty";

/** The Planning part of a project: what its published procurement plans show. `linked`: the project is in the catalog. */
export function Planning({ project, linked }: { project: PlanningProject; linked: boolean }) {
  return <section className="project-documents" aria-labelledby="planning-title">
    <h2 id="planning-title">Planning</h2>
    {linked ? <div className="grid gap-6"><PlanAnalysis key={project.reference} reference={project.reference} /><SavedPlans reference={project.reference} /></div>
      : <PlanningEmpty title="No plan analysis available">The analysis is for projects linked to the project catalog.</PlanningEmpty>}
  </section>;
}
