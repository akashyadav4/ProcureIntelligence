import { PlanList } from "./plan-list";
import { PlanningEmpty, type PlanningProject } from "./planning-empty";

/** The Planning part of a project: its plans, which open in the four-phase plan pages. `linked`: the project is in the catalog. */
export function Planning({ project, linked }: { project: PlanningProject; linked: boolean }) {
  if (linked) return <PlanList project={project} />;
  return <section className="project-documents" aria-labelledby="planning-title">
    <h2 id="planning-title">Planning</h2>
    <PlanningEmpty title="No plans available">Plans are for projects linked to the project catalog.</PlanningEmpty>
  </section>;
}
