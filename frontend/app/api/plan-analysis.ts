/* What the published procurement plans of one project show: how much is bought and how, how long tenders take, and which
   steps run late. Everything is counted from the records; a middle value (median) keeps one extreme tender from moving it. */
import type { PlanAnalysis, PlanGroup } from "@/app/(spaces)/shared/contract";
import { packageStates } from "./monitoring/project-packages";

type Ask = (path: string) => Promise<Response>;
type Activity = { package_id: string; category: string | null; method_code: string | null; plan_status: string | null; estimated_usd: number | null; contract_value_usd: number | null; duration_days: number | null };
type Milestone = { packageId: string; type?: string; name: string; plannedOn: string | null; actualOn: string | null; daysLate: number | null };
type Portfolio = { activities?: Activity[]; milestones?: Milestone[]; documents?: { type: string; publishedOn: string | null; url: string | null }[] };

/** Fewer dates than this say little, so no usual time is given. */
const ENOUGH = 5;
const CLOSED = ["Canceled", "Terminated"];

export function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}
const total = <T>(items: T[], value: (item: T) => number | null) => items.reduce((sum, item) => sum + (value(item) ?? 0), 0);
const usual = (values: number[]) => (values.length >= ENOUGH ? median(values) : null);
const daysOf = (items: Activity[]) => items.flatMap(({ duration_days }) => duration_days ?? []);

function groupBy<T>(items: T[], key: (item: T) => string | null) {
  const groups = new Map<string | null, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups];
}

function signedSums(items: Activity[]) {
  const signed = items.filter(({ estimated_usd, contract_value_usd }) => estimated_usd && contract_value_usd);
  return { count: signed.length, estimated_usd: total(signed, (item) => item.estimated_usd), contract_usd: total(signed, (item) => item.contract_value_usd) };
}

export async function planAnalysis(ask: Ask, query = new URLSearchParams()): Promise<Response> {
  const projectId = query.get("project_id");
  if (!projectId) return Response.json({ code: "invalid", title: "Choose a project." }, { status: 422 });
  const [reply, states] = await Promise.all([ask(`/v1/portfolio?view=ttl&projectId=${encodeURIComponent(projectId)}`), packageStates(ask, [projectId])]);
  if (!reply.ok) return reply;
  const { activities = [], milestones = [], documents = [] }: Portfolio = await reply.json();

  // The same packages the Risk page counts: those in a plan, without the cancelled ones.
  const planned = activities.filter(({ package_id, plan_status }) => {
    const state = states.get(package_id);
    return state ? state.inPlan && state.status !== "cancelled" : !!plan_status && !CLOSED.includes(plan_status);
  });
  const finished = planned.filter(({ package_id, plan_status }) => (states.get(package_id)?.status ?? (plan_status === "Completed" ? "finished" : "")) === "finished");
  const ids = new Set(planned.map(({ package_id }) => package_id));
  const done = new Set(finished.map(({ package_id }) => package_id));
  const days = daysOf(planned);
  const usualDays = usual(days);
  const dated = milestones.filter(({ packageId, plannedOn, actualOn, daysLate }) => ids.has(packageId) && plannedOn && actualOn && daysLate !== null);
  const signings = new Map(dated.filter(({ type }) => type === "signing").map(({ packageId, daysLate }) => [packageId, daysLate!]));
  const split = (key: (item: Activity) => string | null): PlanGroup[] => groupBy(planned, key).map(([name, group]) => {
    const times = daysOf(group);
    const delays = group.flatMap(({ package_id }) => signings.get(package_id) ?? []);
    return {
      name, packages: group.length, finished: group.filter(({ package_id }) => done.has(package_id)).length, estimated_usd: total(group, (item) => item.estimated_usd),
      days: usual(times), timed: times.length, signed: signedSums(group), signing: { late: delays.filter((delay) => delay > 0).length, count: delays.length },
    };
  }).sort((a, b) => b.packages - a.packages);
  const newest = documents.filter(({ type }) => type === "Procurement Plan").sort((a, b) => (b.publishedOn ?? "").localeCompare(a.publishedOn ?? ""))[0];

  return Response.json({
    project_id: projectId, newest: newest ? { published_on: newest.publishedOn, url: newest.url } : null,
    packages: { total: planned.length, finished: finished.length, estimated_usd: total(planned, (item) => item.estimated_usd) },
    signed: signedSums(planned),
    tender: usualDays === null ? null : { days: usualDays, count: days.length },
    steps: groupBy(dated, ({ name }) => name)
      .filter(([, items]) => items.length >= ENOUGH)
      .map(([name, items]) => ({ name: name!, days_late: median(items.map(({ daysLate }) => daysLate!)), late: items.filter(({ daysLate }) => daysLate! > 0).length, count: items.length }))
      .sort((a, b) => b.days_late - a.days_late),
    methods: split(({ method_code }) => method_code), categories: split(({ category }) => category),
  } satisfies PlanAnalysis);
}
