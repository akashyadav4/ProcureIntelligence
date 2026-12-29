import { isCatalogProject, type CatalogProject } from "@/app/workspace/monitoring/monitoring-data";
import { z } from "zod";
import type { Answer, AnswerBlock, Citation } from "@/app/assistant/chat/chat-types";
import { planSchema, unavailable } from "@/app/workspace/planning/plan-data";
import { callApi, sending, useApi } from "@/lib/api-client";

/* The parts of the PRISM API contract, v0.5, that these pages use. Names and shapes match it. */
const text = z.string();
const maybe = z.string().nullish();
const level = z.enum(["low", "medium", "high"]);
const months = z.object({ low: z.number(), high: z.number() });
const person = z.object({ id: text, name: text });
const listOf = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), unavailable });
export { whyMissing } from "@/app/workspace/planning/plan-data";
export type Level = z.infer<typeof level>;

// The chat draws these two, and checks what it can draw itself.
const citation = z.custom<Citation>((value) => !!value && typeof (value as Citation).number === "number" && typeof (value as Citation).title === "string");
const answerBlock = z.custom<AnswerBlock>((value) => !!value && typeof (value as AnswerBlock).type === "string");
export const answerSchema = z.custom<Answer>((value) => !!value && typeof (value as Answer).text === "string" && Array.isArray((value as Answer).blocks) && Array.isArray((value as Answer).citations));

export const sectionIds = ["scope", "qualification", "evaluation", "contract_terms", "budget"] as const;
export type SectionId = (typeof sectionIds)[number];
export const sectionSchema = z.object({ id: z.enum(sectionIds), title: text, complete: z.boolean(), content: text, etag: text, updated_at: text });
export const sectionsSchema = listOf(sectionSchema);
export type Section = z.infer<typeof sectionSchema>;
export const suggestionsSchema = listOf(z.object({ id: text, text, source: text }));
export const checkSchema = z.object({
  id: text, status: z.enum(["running", "done", "failed"]),
  findings: z.array(z.object({ result: z.enum(["pass", "check"]), kind: text, message: text, text_span: maybe, section_id: maybe })), unavailable,
});
export type Check = z.infer<typeof checkSchema>;
export const planSourcesSchema = listOf(z.object({ id: text, section: text, kind: text }));
export const riskSchema = z.object({ overall: level.nullable(), parts: z.array(z.object({ kind: text, level })), claim_id: maybe, unavailable });
const riskSource = z.object({ id: text, title: text, published_on: maybe, url: maybe }).nullable();
export type RiskSource = z.infer<typeof riskSource>;
/** The risk of each project, from the records. `/risk` of the contract is for scores, which the backend does not have yet. */
export const risksSchema = listOf(z.object({
  project_id: text, name: text, country: maybe, loaded: z.boolean(),
  rating: z.object({ report_no: z.number(), reported_on: text, value: text, source: riskSource }).nullable(),
  /** The part of the loan that is paid out, in percent. */
  paid: z.object({ percent: z.number(), as_of: maybe }).nullable(),
  /** The packages in the procurement plans, without the cancelled ones, and how many of them the plans record as finished. */
  finished: z.object({ done: z.number(), total: z.number(), as_of: maybe }).nullable(),
  warnings: z.array(z.object({ id: text, rule: text, title: text, reason: text, dimension: text, severity: level, package_id: maybe, package_name: maybe, since: maybe, source: riskSource })),
}));
export type ProjectRisk = z.infer<typeof risksSchema>["items"][number];
/** Packages with an estimate and a contract, so that the two sums compare the same packages. */
const signedSums = z.object({ count: z.number(), estimated_usd: z.number(), contract_usd: z.number() });
const planGroup = z.object({
  name: maybe, packages: z.number(), finished: z.number(), estimated_usd: z.number(), days: z.number().nullable(), timed: z.number(), signed: signedSums,
  /** Contracts signed after their planned date, of those with both dates. */
  signing: z.object({ late: z.number(), count: z.number() }),
});
export type PlanGroup = z.infer<typeof planGroup>;
/** What the published procurement plans of one project show. Not in the contract: it is worked out from the records. */
export const planAnalysisSchema = z.object({
  project_id: text, newest: z.object({ published_on: maybe, url: maybe }).nullable(),
  packages: z.object({ total: z.number(), finished: z.number(), estimated_usd: z.number() }),
  signed: signedSums,
  /** The middle number of days from notice to contract, and how many packages it comes from. */
  tender: z.object({ days: z.number(), count: z.number() }).nullable(),
  steps: z.array(z.object({ name: text, days_late: z.number(), late: z.number(), count: z.number() })),
  methods: z.array(planGroup), categories: z.array(planGroup),
});
export type PlanAnalysis = z.infer<typeof planAnalysisSchema>;
/** The colour of a World Bank risk rating. The page always shows the rating in the report's own word. */
export const ratingTone = (value: string): Level => {
  const word = value.toLowerCase();
  return word === "low" ? "low" : word === "moderate" ? "medium" : "high";
};
export const expertsSchema = listOf(z.object({ type: z.enum(["person", "community"]), id: text, title: text, similar_project_count: z.number().nullish() }));

export const reviewSchema = z.object({ id: text, reviewer: person, status: z.enum(["waiting", "approved", "changes_requested"]), message: maybe, comment: maybe });
export const reviewsSchema = listOf(reviewSchema);
export const reviewLabels = { waiting: "Waiting", approved: "Approved", changes_requested: "Changes requested", signed: "Signed", not_requested: "Not requested" };
export const briefSchema = z.object({
  id: text, version: z.number(), status: z.enum(["draft", "in_review", "signed"]), plan_id: text, name: text, country: text.optional(), sector: text.optional(), method: maybe, budget_status: text.optional(), delay_risk: level.nullish(), predicted: months.nullish(),
  milestones: z.array(z.object({ name: text, planned_month: z.number(), predicted: months })).optional(),
  sections: z.array(z.object({ id: text, title: text, content: text })), evidence: z.array(citation),
  signatures: z.array(z.object({ person, status: z.enum(["waiting", "approved", "signed", "not_requested"]), signed_at: maybe })),
});
export type Brief = z.infer<typeof briefSchema>;

const measures = z.object({ duration: months, delay_risk: level, price_vs_benchmark_percent: z.number() });
export const runSchema = z.object({
  id: text, name: text, plan_id: text, test_type: text, status: z.enum(["queued", "running", "done", "failed"]), before: measures.nullish(), after: measures.nullish(),
  nearby_effects: z.array(z.object({ name: text, effect: text, plan_id: maybe })).optional(), saved_to_plan: z.boolean().optional(), claim_id: maybe, created_at: text,
});
export const runsSchema = listOf(runSchema);
export type Run = z.infer<typeof runSchema>;
const named = z.object({ code: text, label: text });
export const runOptionsSchema = z.object({ shocks: z.array(named.extend({ sizes: z.array(named) })), alternatives: z.array(named) });

export const noteSchema = z.object({ id: text, title: text, body: text, plan_id: maybe, tags: z.array(text), task_id: maybe, citations: z.array(citation), updated_at: text });
export const notesSchema = listOf(noteSchema);
export type Note = z.infer<typeof noteSchema>;
export const taskSchema = z.object({ id: text, title: text, status: z.enum(["open", "done"]), assignee: person.nullish(), due_date: maybe, note_id: maybe, plan_id: maybe });
export const tasksSchema = listOf(taskSchema);
export type Task = z.infer<typeof taskSchema>;
export const artifactSchema = z.object({ id: text, name: text, kind: text, plan_id: maybe, tags: z.array(text), content: answerBlock.nullish(), text: maybe, citations: z.array(citation).optional(), created_at: text });
export const artifactsSchema = listOf(artifactSchema);
const documentFields = z.object({ id: text, name: text, format: z.enum(["document", "data", "model"]), plan_id: maybe, tags: z.array(text), updated_at: text, url: maybe });
/* The public documents with what PRISM read from them, put together in app/api/document-library.ts. */
const evidence = z.object({ kind: z.enum(["statement", "rating", "result", "change", "package", "risk"]), text, detail: maybe, page: z.number().nullish(), on: maybe });
export type Evidence = z.infer<typeof evidence>;
const libraryDocument = z.object({ id: text, name: text, type: text.nullable(), project_id: text, published_on: text, url: text.nullable(), evidence: z.array(evidence).nullable() });
export type LibraryDocument = z.infer<typeof libraryDocument>;
export const librarySchema = listOf(libraryDocument);
export const documentCountsSchema = z.object({ total: z.number(), projects: z.record(text, z.number()) });
export const documentSchema = documentFields.extend({ passages: z.array(z.object({ locator: text, text })), original_language: maybe, translated: z.boolean().optional(), extension_id: maybe });

const attention = z.object({ id: text, kind: z.enum(["due", "missing_step", "assigned", "suggestion"]), title: text, reason: maybe, route: text, due_date: maybe });
export type Attention = z.infer<typeof attention>;
export const workspaceSchema = z.object({
  continue_plan: planSchema.partial({ sector: true }).nullable(),
  counts: z.object({ active_plans: z.number(), signed_plans: z.number(), notes: z.number(), open_tasks: z.number(), documents: z.number(), saved_runs: z.number(), extensions_being_checked: z.number() }),
  recent_notes: z.array(noteSchema), attention: z.array(attention), unavailable,
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const searchTypes = ["project", "contract", "document", "supplier", "lesson", "person", "country"] as const;
const hit = z.object({ type: z.enum(searchTypes), id: text, title: text, snippet: text.optional(), original_language: maybe, document_id: maybe, counts: z.record(text, z.number()).optional() });
export const searchSchema = z.object({ exact_match: hit.nullable(), items: z.array(hit), type_counts: z.record(text, z.number()) });
export type Hit = z.infer<typeof hit>;

export const extensionSchema = z.object({ id: text, type: z.enum(["data", "model"]), name: text, purpose: maybe, status: z.enum(["checking", "needs_review", "waiting_approval", "approved", "rejected"]), in_catalog: z.boolean(), in_use: z.boolean().optional(), document_id: maybe, unavailable });
export const extensionsSchema = listOf(extensionSchema);
export type Extension = z.infer<typeof extensionSchema>;
export const validationSchema = z.object({ status: z.enum(["running", "done", "failed"]), quality: maybe, complete_rows_percent: z.number().nullish(), matches_to_review: z.number().nullish(), accuracy: maybe, regional_fairness: maybe, safety: maybe });
export const matchSchema = z.object({ id: text, source_value: text, candidate_name: text, decision: z.enum(["pending", "same", "different"]) });
export const matchesSchema = listOf(matchSchema);

export const datasets = { contracts: "Contracts", plans: "Plans", suppliers: "Suppliers", my_sources: "My sources" };
export type Dataset = keyof typeof datasets;
const datasetId = z.enum(["contracts", "plans", "suppliers", "my_sources"]);
const reportBlock = z.object({ id: text, type: z.enum(["chart", "table", "map", "text"]), title: text.optional(), text: text.optional(), dataset: datasetId.optional(), measure: text.optional(), group_by: text.optional(), period: text.optional(), chart_type: text.optional() });
export type ReportBlock = z.infer<typeof reportBlock>;
const reportSummary = z.object({ id: text, name: text, datasets: z.array(datasetId), open_conflicts: z.number(), updated_at: text });
export const reportsSchema = listOf(reportSummary);
export const reportSchema = reportSummary.extend({ blocks: z.array(reportBlock) });
export type Report = z.infer<typeof reportSchema>;
export const templatesSchema = listOf(z.object({ id: text, name: text }));
export const queryResultSchema = z.object({ columns: z.array(z.object({ key: text, label: text, type: z.enum(["string", "number", "date", "country", "region"]), unit: maybe })), rows: z.array(z.record(text, z.unknown())), total_rows: z.number().optional(), truncated: z.boolean().optional() });
const side = z.object({ label: text, value: text, document_id: maybe });
export const conflictSchema = z.object({ id: text, item: text, source_a: side, source_b: side, priority: level, status: z.enum(["open", "resolved"]) });
export const conflictsSchema = listOf(conflictSchema);
export type Conflict = z.infer<typeof conflictSchema>;
export const missingSchema = listOf(z.object({ contract_id: text, name: text, predicted_months: z.number() }));

export const watchListSchema = listOf(z.object({ id: text, target_type: z.enum(["project", "contract", "supplier"]), target_id: text, title: text, last_change: maybe, last_changed_at: maybe }));
export const dimensionsSchema = listOf(z.object({ code: text, label: text }));
export const exportSchema = z.object({ id: text, status: z.enum(["queued", "running", "done", "failed"]), unavailable });
export const guidanceSchema = z.object({ rule: text, help: text });
export const destinationSchema = z.object({ route: text, reason: text });

const base = "/api/contract/";
export const at = encodeURIComponent;
export const anything = z.unknown();
/** The projects the person can see. */
export const catalogUrl = "/api/monitoring/projects?limit=200";
export const catalogSchema = z.object({ projects: z.array(z.custom<CatalogProject & ProjectTopics>(isCatalogProject)) });
type ProjectTopics = { sector?: string | null; themes?: { name: string }[] };
/** The map of projects. The backend has it, and the contract does not name it. */
export const mapSchema = z.object({
  projects: z.array(z.custom<CatalogProject & ProjectTopics & { implementationStatus?: string | null; latestProgressOn?: string | null }>(isCatalogProject)),
  locations: z.array(z.object({ location_id: text, project_id: text, name: maybe, latitude: z.number().nullable(), longitude: z.number().nullable(), is_approximate: z.boolean().nullish() })),
});

export const useContract = <T,>(path: string | null, schema: z.ZodType<T>, version: string | number = "") => useApi(path === null ? null : base + path, schema, version);
/** Opens a new chat with the start of a question already written. */
export const askUrl = (start: string) => `/assistant?ask=${at(start)}`;
export const send = <T,>(method: "POST" | "PATCH" | "PUT" | "DELETE", path: string, schema: z.ZodType<T>, body?: unknown, etag?: string) => callApi(base + path, schema, sending(method, body, etag));
export const read = <T,>(path: string, schema: z.ZodType<T>, signal?: AbortSignal) => callApi(base + path, schema, { signal });

/** Starts work that runs in the background, then asks for it until it is finished. */
export async function finish<T extends { status: string; unavailable?: { reason: string }[] }>(first: T, again: () => Promise<{ data: T }>): Promise<T> {
  let current = first;
  for (let tries = 0; current.status === "running" || current.status === "queued"; tries++) {
    if (tries === 60) throw new Error("This is taking longer than expected. Try again later.");
    await new Promise((resolve) => setTimeout(resolve, tries < 5 ? 600 : 2_000));
    current = (await again()).data;
  }
  if (current.status === "failed") throw new Error(current.unavailable?.[0]?.reason ?? "This could not be finished. Try again.");
  return current;
}

/** The page here for a place the contract names, such as "/workspace/plans/PL-001/decide". */
export function pageFor(route: string) {
  if (/^\/(?:assistant|workbench)(?:[/?]|$)/.test(route)) return route;
  if (/^\/search(?:\?|$)/.test(route)) return "/assistant";
  if (route === "/workspace/risk") return "/my-workspace/risk";
  const plan = route.match(/^\/workspace\/plans(\/.*)?$/);
  if (plan) return `/plans${plan[1] ?? ""}`;
  const [, kind, id] = route.match(/^\/workspace\/(notes|tasks|artifacts|documents)(?:\/([\w-]+))?$/) ?? [];
  if (kind) return id ? `/documents/${id}` : `/documents?tab=${kind}`;
  return "/my-workspace";
}
