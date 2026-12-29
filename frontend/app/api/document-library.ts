/* The public documents of the projects, and what PRISM read from each one: the packages a plan lists, the statements,
   ratings and results a progress report gives, the changes a paper made and the risks found in it. The backend keeps these
   apart, each record with the ID of its document, so they are put together here. */
import type { Evidence, LibraryDocument } from "@/app/(spaces)/shared/contract";

type Ask = (path: string) => Promise<Response>;
type Listed = { id: string; name: string; type: string | null; project_id: string; updated_at: string; url: string | null };
type Found = [document: string | null | undefined, evidence: Evidence];
export type Portfolio = { activities?: { evidence_id?: string | null; package_id: string; description?: string | null; reference?: string | null; plan_status?: string | null }[] };
export type Implementation = {
  latestDevelopment?: { observations?: { evidenceId?: string | null; evidencePage?: number | null; statement: string; activity?: string | null }[] } | null;
  plannedAndActualWork?: { measures?: { evidenceId?: string | null; evidencePage?: number | null; name: string; comment?: string | null }[] } | null;
  history?: { reports?: { evidenceId?: string | null; ratings?: Record<string, string | null> }[]; projectChanges?: { evidenceId?: string | null; description: string; changedOn?: string | null }[] };
  warnings?: { evidenceId?: string | null; title: string; packageId?: string | null }[];
};

const PAGE = 200; // the most the backend sends at once
const AT_ONCE = 4;
const words = (code: string) => code.charAt(0).toUpperCase() + code.slice(1).replaceAll("_", " ");

async function allDocuments(ask: Ask): Promise<{ items: Listed[]; failed?: Response }> {
  const items: Listed[] = [];
  for (let cursor: string | null = ""; cursor !== null;) {
    const reply = await ask(`/v1/documents?${new URLSearchParams({ limit: String(PAGE), ...(cursor && { cursor }) })}`);
    if (!reply.ok) return { items: [], failed: reply };
    const page: { items: Listed[]; next_cursor?: string | null } = await reply.json();
    items.push(...page.items);
    cursor = page.next_cursor || null;
  }
  return { items };
}

/** What was read from each document of one project, by the ID of the document. */
export function evidenceOf({ activities = [] }: Portfolio, { latestDevelopment, plannedAndActualWork, history, warnings = [] }: Implementation) {
  const names = new Map(activities.map(({ package_id, description, reference }) => [package_id, description?.trim() || reference || package_id]));
  const found: Found[] = [
    ...(latestDevelopment?.observations ?? []).map((item): Found => [item.evidenceId, { kind: "statement", text: item.statement, detail: item.activity, page: item.evidencePage }]),
    ...(history?.reports ?? []).flatMap(({ evidenceId, ratings = {} }) => Object.entries(ratings).flatMap(([code, value]): Found[] => (value ? [[evidenceId, { kind: "rating", text: `${words(code)}: ${value}` }]] : []))),
    ...(plannedAndActualWork?.measures ?? []).map((item): Found => [item.evidenceId, { kind: "result", text: item.name, detail: item.comment, page: item.evidencePage }]),
    ...(history?.projectChanges ?? []).map((item): Found => [item.evidenceId, { kind: "change", text: item.description, on: item.changedOn }]),
    ...activities.map((item): Found => [item.evidence_id, { kind: "package", text: names.get(item.package_id)!, detail: item.plan_status && `Plan status: ${item.plan_status}` }]),
    ...warnings.map((item): Found => [item.evidenceId, { kind: "risk", text: item.title, detail: item.packageId && names.get(item.packageId) }]),
  ];
  const byDocument = new Map<string, Evidence[]>();
  for (const [document, evidence] of found) if (document) byDocument.set(document, [...(byDocument.get(document) ?? []), evidence]);
  return byDocument;
}

/** How many documents there are, in all and in each project. */
export async function documentCounts(ask: Ask): Promise<Response> {
  const { items, failed } = await allDocuments(ask);
  if (failed) return failed;
  const projects: Record<string, number> = {};
  for (const { project_id } of items) projects[project_id] = (projects[project_id] ?? 0) + 1;
  return Response.json({ total: items.length, projects });
}

/** Every document, or those of the project asked for, newest first. `evidence` is null when it could not be read. */
export async function documentLibrary(ask: Ask, query = new URLSearchParams()): Promise<Response> {
  const { items, failed } = await allDocuments(ask);
  if (failed) return failed;
  const wanted = query.get("project_id");
  const listed = items.filter(({ project_id }) => !wanted || project_id === wanted);
  const projects = [...new Set(listed.map(({ project_id }) => project_id))];
  const read = new Map<string, Map<string, Evidence[]> | null>();
  const readOne = async (project: string) => {
    const id = encodeURIComponent(project);
    const [portfolio, implementation] = await Promise.all([ask(`/v1/portfolio?view=ttl&projectId=${id}`), ask(`/v1/geospatial/projects/${id}/implementation`)]);
    read.set(project, portfolio.ok && implementation.ok ? evidenceOf(await portfolio.json(), await implementation.json()) : null);
  };
  for (let start = 0; start < projects.length; start += AT_ONCE) await Promise.all(projects.slice(start, start + AT_ONCE).map(readOne));
  return Response.json({ items: listed.map(({ id, name, type, project_id, updated_at, url }): LibraryDocument => {
    const evidence = read.get(project_id);
    return { id, name, type, project_id, published_on: updated_at.slice(0, 10), url, evidence: evidence ? evidence.get(id) ?? [] : null };
  }) });
}
