/* The risk of each project from what the backend already has: the warnings that fixed rules find in the records, the rating
   of the latest progress report, the money paid and the packages the plans record as finished. Nothing here is a score or a
   forecast. `/v1/risk` is for scores, and gives none yet, so its reason is passed on. */
import type { ProjectRisk } from "@/app/(spaces)/shared/contract";
import { share } from "@/app/(spaces)/shared/risk-causes";
import { allRecords } from "./map-records";
import { ofProject, packageStates } from "./monitoring/project-packages";

type Ask = (path: string) => Promise<Response>;
type Listed = { projectId: string; name: string; country?: { name: string } | null; commitmentUsd?: number | null };
type Warning = { warningId: string; rule: string; title: string; reason: string; severity: "high" | "medium" | "low"; riskDimension: string; packageId: string | null; raisedOn: string | null; evidenceId: string | null };
type Implementation = {
  history?: { reports?: { reportNo: number; reportedOn: string; evidenceId?: string | null; ratings?: Record<string, string | null> }[] };
  warnings?: Warning[];
  documents?: { evidenceId: string; type: string; publishedOn: string | null; url: string | null }[];
};
type Portfolio = { disbursement?: { projectId: string; actualToDateUsd?: number | null; asOf?: string | null }[] };
type Package = { package_id: string; description?: string | null; plan_published_on?: string | null };

const AT_ONCE = 4;

async function projectRisk(ask: Ask, { projectId, name, country, commitmentUsd }: Listed): Promise<{ failed?: Response; risk: ProjectRisk }> {
  const about = { project_id: projectId, name, country: country?.name ?? null };
  const id = encodeURIComponent(projectId);
  const [reply, records, money, states] = await Promise.all([ask(`/v1/geospatial/projects/${id}/implementation`), allRecords(ask, "packages", ofProject(projectId)), ask(`/v1/portfolio?view=ttl&projectId=${id}`), packageStates(ask, [projectId])]);
  const failed = reply.ok ? records.failed : reply;
  if (failed) return { failed, risk: { ...about, loaded: false, rating: null, paid: null, finished: null, warnings: [] } };
  const found: Implementation = await reply.json();
  const documents = new Map((found.documents ?? []).map(({ evidenceId, type, publishedOn, url }) => [evidenceId, { id: evidenceId, title: type, published_on: publishedOn, url }]));
  const source = (evidence: string | null | undefined) => (evidence && documents.get(evidence)) || null;
  const packages = records.items as Package[];
  const names = new Map(packages.map(({ package_id, description }) => [package_id, description?.trim()]));
  const rated = (found.history?.reports ?? []).findLast(({ ratings }) => ratings?.overall_risk);
  // The figures are an extra: without them the risks still show.
  const paid = (money.ok ? (await money.json()) as Portfolio : {}).disbursement?.find((item) => item.projectId === projectId);
  const planned = [...states.values()].filter(({ inPlan, status }) => inPlan && status !== "cancelled");
  return { risk: {
    ...about, loaded: true,
    rating: rated ? { report_no: rated.reportNo, reported_on: rated.reportedOn, value: rated.ratings!.overall_risk!, source: source(rated.evidenceId) } : null,
    paid: commitmentUsd && paid?.actualToDateUsd != null ? { percent: share(paid.actualToDateUsd, commitmentUsd), as_of: paid.asOf ?? null } : null,
    finished: planned.length ? {
      done: planned.filter(({ status }) => status === "finished").length, total: planned.length,
      as_of: packages.flatMap(({ plan_published_on }) => plan_published_on ?? []).sort().at(-1) ?? null,
    } : null,
    warnings: (found.warnings ?? []).map((item) => ({
      id: item.warningId, rule: item.rule, title: item.title, reason: item.reason, dimension: item.riskDimension, severity: item.severity, package_id: item.packageId,
      package_name: (item.packageId && names.get(item.packageId)) || null, since: item.raisedOn, source: source(item.evidenceId),
    })),
  } };
}

/** The projects, or the one asked for, with their figures and their open warnings, worst first. */
export async function riskRecords(ask: Ask, query = new URLSearchParams()): Promise<Response> {
  const [list, scores] = await Promise.all([ask("/v1/projects?limit=200&offset=0"), ask("/v1/risk")]);
  if (!list.ok) return list;
  const wanted = query.get("project_id");
  const listed = ((await list.json()).projects ?? []).filter(({ projectId }: Listed) => !wanted || projectId === wanted) as Listed[];
  const read: Awaited<ReturnType<typeof projectRisk>>[] = [];
  for (let start = 0; start < listed.length; start += AT_ONCE) read.push(...await Promise.all(listed.slice(start, start + AT_ONCE).map((item) => projectRisk(ask, item))));
  // One project that cannot be read says so on the page. When none can, the reply says why.
  const failed = read.length && read.every((item) => item.failed) ? read[0].failed : undefined;
  if (failed) return failed;
  const { unavailable = [] } = scores.ok ? await scores.json() : {};
  return Response.json({ items: read.map(({ risk }) => risk), unavailable });
}
