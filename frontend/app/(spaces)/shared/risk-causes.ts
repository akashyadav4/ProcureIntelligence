import type { Level, ProjectRisk } from "./contract";

export const levels = ["high", "medium", "low"] as const satisfies readonly Level[];
/** What puts a warning at each level: the limits of the backend's rules. */
export const levelMeaning: Record<Level, string> = {
  high: "A step more than a year late, or a project still open after its closing date.",
  medium: "A step or contract more than 90 days late, a tender with no award, or a missed target.",
  low: "A step or contract less than 90 days late.",
};

export type RiskItem = ProjectRisk["warnings"][number] & { project_id: string; project: string };
export type Cause = { rule: string; label: string; kind: string; about: string; items: RiskItem[]; percent: number };

/** The kinds of risk that the rules check today. */
const kinds: Record<string, string> = { schedule: "Schedule", cost: "Cost", market: "Market", implementation: "Delivery" };
/** The backend's rules in plain words. */
const rules: Record<string, { label: string; about: string }> = {
  milestone_overdue: { label: "Procurement step is late", about: "The planned date has passed and the plan shows no actual date." },
  completion_overdue: { label: "Contract not recorded as finished", about: "The planned end date has passed and the plan shows no completion date." },
  no_award_published: { label: "No award published", about: "Bids were due more than 180 days ago and no award is published." },
  target_not_reached: { label: "Project target not reached", about: "The latest progress report shows less than the end target." },
  closing_date_passed: { label: "Project past its closing date", about: "The closing date has passed and the project is still listed as active." },
  closing_date_near: { label: "Project closes soon", about: "The project closes within 180 days." },
};

export const share = (part: number, all: number) => (all ? Math.round((part / all) * 100) : 0);
/** A share in words: a small part never reads as nothing, and a part never reads as all. */
export const percentText = (part: number, all: number) => (part && share(part, all) === 0 ? "less than 1%" : part < all && share(part, all) === 100 ? "over 99%" : `${share(part, all)}%`);

export const riskItems = (projects: ProjectRisk[]): RiskItem[] => projects.flatMap(({ project_id, name, warnings }) => warnings.map((item) => ({ ...item, project_id, project: name })));
export const countLevels = (items: { severity: Level }[]) => {
  const count = (level: Level) => items.filter(({ severity }) => severity === level).length;
  return { high: count("high"), medium: count("medium"), low: count("low") };
};

/** What causes the risks of one level, the most common first. */
export function causesOf(items: RiskItem[], level: Level): Cause[] {
  const mine = items.filter(({ severity }) => severity === level);
  return [...new Set(mine.map(({ rule }) => rule))].map((rule) => {
    const same = mine.filter((item) => item.rule === rule);
    const known = rules[rule] ?? { label: same[0].title, about: "" };
    return { rule, ...known, kind: kinds[same[0].dimension] ?? same[0].dimension, items: same, percent: share(same.length, mine.length) };
  }).sort((a, b) => b.items.length - a.items.length);
}

/** How many risks each cause has at each level, the most common cause first. */
export function causeGrid(items: RiskItem[]) {
  return [...new Set(items.map(({ rule }) => rule))].map((rule) => {
    const same = items.filter((item) => item.rule === rule);
    return { rule, label: rules[rule]?.label ?? same[0].title, total: same.length, counts: countLevels(same) };
  }).sort((a, b) => b.total - a.total);
}

/** The World Bank's scale for the risk of a project, from the lowest. */
export const ratings = ["Low", "Moderate", "Substantial", "High"] as const;
/** The place of a rating on the scale, or -1 when the report uses another word. */
export const ratingStep = (value: string) => ratings.findIndex((name) => name.toLowerCase() === value.trim().toLowerCase());
/** The project with the highest rating. */
export const highestRated = (projects: ProjectRisk[]) => projects.filter(({ rating }) => rating).sort((a, b) => ratingStep(b.rating!.value) - ratingStep(a.rating!.value)).at(0);
