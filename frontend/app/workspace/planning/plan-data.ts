import { z } from "zod";
import { procurementMethod } from "../monitoring/monitoring-data";
import { projectUrl } from "../pixie/companion-navigation";

/** The plan part of the PRISM API contract, v0.5. Names and shapes match it. */
export const planSteps = ["understand", "decide", "draft", "review"] as const;
export type PlanStep = (typeof planSteps)[number];

/** What the backend says it cannot give yet, and why. */
export const unavailable = z.array(z.object({ item: z.string(), reason: z.string() })).optional();
export const whyMissing = (reply: { unavailable?: { item: string; reason: string }[] } | undefined, item: string) => reply?.unavailable?.find((entry) => entry.item === item)?.reason;

const planSummary = z.object({
  id: z.string(),
  name: z.string(),
  country: z.string(),
  step: z.enum(planSteps),
  status: z.enum(["in_progress", "in_review", "signed"]),
  delay_risk: z.enum(["low", "medium", "high"]).nullable(),
  target_date: z.string().nullable(),
  owner: z.object({ id: z.string(), name: z.string() }),
  shared: z.boolean(),
  updated_at: z.string(),
});
export const planListSchema = z.object({ items: z.array(planSummary), next_cursor: z.string().nullable() });
export const planSchema = planSummary.extend({
  project_id: z.string().nullish(),
  sector: z.string(),
  category: z.enum(["works", "goods", "services"]).nullish(),
  user_role: z.string().nullish(),
  method: z.string().nullish(),
  planned_duration_months: z.number().nullish(),
});

const monthRange = z.object({ low: z.number(), high: z.number() });
const money = z.object({ amount: z.string(), currency: z.string() });
export const lessonsSchema = z.object({
  items: z.array(z.object({
    text: z.string(),
    citation: z.object({ number: z.number(), title: z.string(), document_id: z.string().nullish(), locator: z.string().nullish(), as_of: z.string().nullish() }),
  })), unavailable,
});
/** The contract also sends supplier shares and track records. Planning leaves suppliers out for now. */
export const marketSchema = z.object({
  reference_prices: z.array(z.object({ item: z.string(), unit: z.string(), low: money, high: money })),
  method_results: z.array(z.object({ method: z.string(), typical_duration: monthRange, average_bidders: z.number().nullable() })),
  data_as_of: z.string().nullish(), unavailable,
});
export const methodsSchema = z.object({
  options: z.array(z.object({ method: z.string(), summary: z.string(), suggested: z.boolean() })),
  claim_id: z.string().nullish(), unavailable,
});
export const timelineSchema = z.object({
  planned_months: z.number().nullable(),
  predicted: monthRange.nullable(),
  verdict: z.enum(["shorter_than_similar", "in_line", "longer_than_similar"]).nullable(),
  message: z.string(),
  comparable_project_count: z.number(),
  claim_id: z.string().nullish(), unavailable,
});

export type PlanSummary = z.infer<typeof planSummary>;
export type Plan = z.infer<typeof planSchema>;
export type Timeline = z.infer<typeof timelineSchema>;

export const stepLabels: Record<PlanStep, string> = { understand: "Understand", decide: "Decide", draft: "Draft", review: "Review and sign" };
export const statusLabels: Record<PlanSummary["status"], string> = { in_progress: "In progress", in_review: "In review", signed: "Signed" };
export const riskLabels = { low: "Low", medium: "Medium", high: "High" };
export const sectors = ["agriculture", "digital", "education", "energy", "health", "transport", "water"];
export const roles = ["task_team_leader", "procurement_specialist"];

/** A code from the API as words: "open_international" becomes "Open international". */
export function codeLabel(code: string) {
  const text = code.replaceAll("_", " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Records name a method with letters, such as RFB. The contract's own names are words. */
export const methodLabel = (method: string) => (/^[A-Z]{2,5}$/.test(method) ? procurementMethod(method) : codeLabel(method));

/** The plans of one project, inside its workspace page. A plan itself opens in the /plans pages. */
export const planningUrl = (projectId: string) => `${projectUrl(projectId)}&tab=planning`;

export function hasReached(plan: Pick<Plan, "step">, step: PlanStep) {
  return planSteps.indexOf(plan.step) >= planSteps.indexOf(step);
}

export function monthsLabel({ low, high }: { low: number; high: number }) {
  return low === high ? `${low} ${low === 1 ? "month" : "months"}` : `${low} to ${high} months`;
}

export function formatMoney({ amount, currency }: { amount: string; currency: string }) {
  const value = Number(amount);
  if (!amount.trim() || !Number.isFinite(value)) return "Not reported";
  const text = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
  return currency === "USD" ? `US$${text}` : `${currency} ${text}`;
}

/** Below this many similar projects or past tenders, a range says more than the records do (design.md, section 7, rule 15). */
export const minimumForRange = 20;
export function canShowRange<T extends Pick<Timeline, "comparable_project_count" | "predicted" | "planned_months">>(timeline: T, tenders = 0): timeline is T & { planned_months: number; predicted: { low: number; high: number } } {
  return Math.max(timeline.comparable_project_count, tenders) >= minimumForRange && !!timeline.predicted && timeline.planned_months !== null;
}

/** The month axis: at most seven whole-month ticks, with the last one at or after every value. */
export function monthAxis(values: number[]) {
  const top = Math.max(1, ...values);
  const step = [1, 2, 3, 6, 12, 24].find((size) => Math.ceil(top / size) <= 6) ?? Math.ceil(top / 6);
  const end = Math.ceil(top / step) * step;
  return { end, ticks: Array.from({ length: end / step + 1 }, (_, index) => index * step) };
}
