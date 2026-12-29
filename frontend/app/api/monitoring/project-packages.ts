/* The current backend lists projects without their packages, and has the packages with its map. These put the two together
   in the shape the project pages read. A record that already has its packages is left as it is. */
type Row = Record<string, unknown>;
type Package = { package_id: string; project_id: string; description: string | null; category: string | null; method_code: string | null; status: string | null; first_notice_on: string | null; deadline_on: string | null; signed_on: string | null; plan_status?: string | null };

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
/** The days from the notice to the contract, or until today while there is none, as on the package's own page. */
function ageOf({ first_notice_on, signed_on }: Package) {
  const days = first_notice_on ? daysBetween(first_notice_on, signed_on ?? new Date().toISOString().slice(0, 10)) : -1;
  return days < 0 ? null : days;
}

const groups: Record<string, string> = { Goods: "GO", Works: "CW", "Consultant Services": "CS", "Non-consulting Services": "NC" };

type Ask = (path: string) => Promise<Response>;
export type PackageState = { status: string; inPlan: boolean };
/** The state of each package, by its ID. */
export type PackageStates = Map<string, PackageState>;

const MOST_PROJECTS = 20;
/** The state the backend gives each package of these projects, the same as on the package's own page. It has one call for
    each project, so for a long list, or when it cannot say, the state comes from the package's record instead. */
export async function packageStates(ask: Ask, projectIds: string[]): Promise<PackageStates> {
  if (projectIds.length > MOST_PROJECTS) return new Map();
  const read = await Promise.all(projectIds.map(async (id) => {
    try {
      const reply = await ask(`/v1/projects/${encodeURIComponent(id)}/package-timelines`);
      return reply.ok ? ((await reply.json()).packages ?? []) as { packageId: string; status: string; plan: unknown }[] : [];
    } catch {
      return [];
    }
  }));
  return new Map(read.flat().map(({ packageId, status, plan }) => [packageId, { status, inPlan: !!plan }]));
}

/** A signed contract is active until the plan records that it is finished. An open package with no notice is still only planned. */
function stateOf({ package_id, status, plan_status, first_notice_on, deadline_on }: Package, states?: PackageStates) {
  const state = states?.get(package_id)?.status ?? (status === "awarded" ? (plan_status === "Completed" ? "finished" : "active") : status === "unknown" || !status ? "open" : status);
  return state === "open" && !first_notice_on && !deadline_on ? "planned" : state;
}

/** A cancelled package and one that is only planned are neither finished nor active. */
function counts(packages: Package[], states?: PackageStates) {
  const having = (...wanted: string[]) => packages.filter((item) => wanted.includes(stateOf(item, states))).length;
  return { active: having("active", "open"), finished: having("finished"), replaced: having("replaced"), stale: having("stale") };
}

function phaseOf(item: Package, state: string) {
  if (state === "finished") return "completion";
  if (state === "stale") return "evaluation";
  if (state === "planned") return "planning";
  if (state === "active") return item.status === "awarded" || item.signed_on ? "contract" : "evaluation";
  return state === "open" ? "bidding" : null;
}

function summary(item: Package, states?: PackageStates) {
  const state = stateOf(item, states);
  return {
    packageId: item.package_id, projectId: item.project_id, description: item.description, procGroup: item.category ? groups[item.category] ?? item.category : null, methodCode: item.method_code,
    status: state === "open" ? "active" : state === "planned" ? null : state, phase: phaseOf(item, state), reason: null, ageDays: ageOf(item),
    tenderStart: item.first_notice_on, awardDate: item.signed_on, lastNotice: null, contractEnd: null, forecast: null, warnings: [],
  };
}

export const lacksPackages = (project: Row) => !!project?.projectId && !project.packages && !project.packageList;
/** The filter that keeps one project's records, or none. */
export const ofProject = (projectId?: string) => new URLSearchParams(projectId ? { projectId } : {});

type Listed = { id: string; name?: string | null; type?: string | null; updated_at?: string | null; url?: string | null };
const MOST_PAGES = 10;
/** The public documents of a project, newest first, in the shape its Documents page reads. */
export async function projectDocuments(ask: Ask, projectId: string) {
  const found: Listed[] = [];
  let cursor: string | null | undefined = "";
  for (let page = 0; page < MOST_PAGES && cursor != null; page++) {
    const reply: Response = await ask(`/v1/documents?limit=100&project_id=${encodeURIComponent(projectId)}${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
    if (!reply.ok) return undefined;
    const { items = [], next_cursor }: { items?: Listed[]; next_cursor?: string | null } = await reply.json();
    found.push(...items);
    cursor = next_cursor || null;
  }
  return found.map(({ id, name, type, updated_at, url }) => ({ docId: id, title: name ?? null, type: type ?? null, date: updated_at?.slice(0, 10) ?? null, pdfUrl: url ?? null, textUrl: null }));
}

const own = (packages: Package[], project: Row) => packages.filter(({ project_id }) => project_id === project.projectId);

export function withCounts(project: Row, packages: Package[], states?: PackageStates) {
  return { ...project, tracked: project.tracked ?? true, packages: counts(own(packages, project), states) };
}

export function withPackageList(project: Row, packages: Package[], states?: PackageStates) {
  const mine = own(packages, project);
  const packageList = mine.map((item) => summary(item, states));
  return { ...project, tracked: project.tracked ?? true, isr: null, packageList, procurement: { packages: counts(mine, states), bidding: packageList.filter(({ phase }) => phase === "bidding").length } };
}

/** One package, with what the map knows about it. Similar packages and notices are not known. */
export function packageRecord(packageId: string, projects: Row[], packages: Package[]) {
  const item = packages.find(({ package_id }) => package_id === packageId);
  const project = projects.find(({ projectId }) => projectId === item?.project_id);
  return item && { ...summary(item), projectName: project?.name ?? null, closingDate: project?.closingDate ?? null, comparables: [], notices: [], isr: null };
}
