import { FilePenLine, Lightbulb, Scale, Signature, type LucideIcon } from "lucide-react";
import { planSteps, stepLabels, type Plan, type PlanStep } from "@/app/workspace/planning/plan-data";

/** The four phases of a plan, and the steps of the guided form inside each one. */
export const phases: { id: PlanStep; label: string; Icon: LucideIcon; about: string; steps: { id: string; name: string }[] }[] = [
  { id: "understand", label: stepLabels.understand, Icon: Lightbulb, about: "Learn from similar projects", steps: [{ id: "setup", name: "Project setup" }, { id: "lessons", name: "Lessons" }, { id: "market", name: "Market evidence" }] },
  { id: "decide", label: stepLabels.decide, Icon: Scale, about: "Pick a method and a date", steps: [{ id: "method", name: "Method" }, { id: "timeline", name: "Timeline" }] },
  { id: "draft", label: stepLabels.draft, Icon: FilePenLine, about: "Write and check each section", steps: [{ id: "scope", name: "Scope" }, { id: "qualification", name: "Qualification" }, { id: "evaluation", name: "Evaluation" }, { id: "contract_terms", name: "Contract terms" }, { id: "budget", name: "Budget table" }] },
  { id: "review", label: stepLabels.review, Icon: Signature, about: "Check risks, then sign", steps: [{ id: "risk", name: "Risk" }, { id: "wording", name: "Plan check" }, { id: "reviewers", name: "Reviewers" }, { id: "sign", name: "Sign off" }] },
];

export type PhaseState = "done" | "current" | "todo";
export function phaseState(plan: Pick<Plan, "step" | "status">, phase: PlanStep): PhaseState {
  if (plan.status === "signed") return "done";
  const gap = planSteps.indexOf(phase) - planSteps.indexOf(plan.step);
  return gap < 0 ? "done" : gap ? "todo" : "current";
}
export const phaseWords: Record<PhaseState, string> = { done: "Done", current: "You are here", todo: "Not started" };

/** The plan analysis, of one project if given. */
export const plansUrl = (projectId?: string) => (projectId ? `/plans?project=${encodeURIComponent(projectId)}` : "/plans");
export const planUrl = (id: string, phase?: PlanStep | "brief", step?: string) => `/plans/${encodeURIComponent(id)}${phase ? `/${phase}` : ""}${step ? `?step=${step}` : ""}`;

/** The step to open first: the first one that is not done. */
export function firstOpen(steps: { id: string; done: boolean }[]) {
  return (steps.find(({ done }) => !done) ?? steps[0]).id;
}
