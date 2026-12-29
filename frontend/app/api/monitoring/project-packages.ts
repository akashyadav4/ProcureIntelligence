/* The current backend lists projects without their packages, and has the packages with its map. These put the two together
   in the shape the project pages read. A record that already has its packages is left as it is. */
type Row = Record<string, unknown>;
type Package = { package_id: string; project_id: string; description: string | null; category: string | null; method_code: string | null; status: string | null; first_notice_on: string | null; deadline_on: string | null; signed_on: string | null };

const groups: Record<string, string> = { Goods: "GO", Works: "CW", "Consultant Services": "CS", "Non-consulting Services": "NC" };

/** A package with an award counts as finished, as in the backend's own overview. A cancelled one and one that is only planned
    are neither finished nor active. The rest are active. */
function counts(packages: Package[]) {
  const finished = packages.filter(({ status }) => status === "awarded").length;
  const inactive = packages.filter(({ status }) => status === "cancelled" || status === "planned").length;
  return { active: packages.length - finished - inactive, finished, replaced: 0, stale: 0 };
}

function summary(item: Package, today: string) {
  const open = item.status !== "awarded" && !!item.deadline_on && item.deadline_on >= today;
  return {
    packageId: item.package_id, projectId: item.project_id, description: item.description, procGroup: item.category ? groups[item.category] ?? item.category : null, methodCode: item.method_code,
    status: null, phase: item.status === "awarded" ? "award" : open ? "bidding" : null, reason: null, ageDays: null,
    tenderStart: item.first_notice_on, awardDate: item.signed_on, lastNotice: null, contractEnd: null, forecast: null, warnings: [],
  };
}

export const lacksPackages = (project: Row) => !!project?.projectId && !project.packages && !project.packageList;
/** The filter that keeps one project's records, or none. */
export const ofProject = (projectId?: string) => new URLSearchParams(projectId ? { projectId } : {});

const own = (packages: Package[], project: Row) => packages.filter(({ project_id }) => project_id === project.projectId);

export function withCounts(project: Row, packages: Package[]) {
  return { ...project, tracked: project.tracked ?? true, packages: counts(own(packages, project)) };
}

export function withPackageList(project: Row, packages: Package[], today: string) {
  const mine = own(packages, project);
  const packageList = mine.map((item) => summary(item, today));
  return { ...project, tracked: project.tracked ?? true, isr: null, packageList, procurement: { packages: counts(mine), bidding: packageList.filter(({ phase }) => phase === "bidding").length } };
}

/** One package, with what the map knows about it. Similar packages and notices are not known. */
export function packageRecord(packageId: string, projects: Row[], packages: Package[], today: string) {
  const item = packages.find(({ package_id }) => package_id === packageId);
  const project = projects.find(({ projectId }) => projectId === item?.project_id);
  return item && { ...summary(item, today), projectName: project?.name ?? null, closingDate: project?.closingDate ?? null, comparables: [], notices: [], isr: null };
}
