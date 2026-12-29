import { countryName, isProjectRecord, monitoringPackageDetails, type CatalogProject } from "./monitoring/monitoring-data";
import { workspaceKey as storageKey } from "./demo-account/demo-state";
import { readUserValue, writeUserValue } from "./demo-account/demo-storage";
import type { TrackedPlan } from "./home/home-tender-data";
import type { PackageReviewSummary } from "./packages/package-review-data";
import type { ChatIdentity } from "./pixie/workspace-chats";
import type { TenderTurn } from "./pixie/tender-conversation";

/* The projects of this workspace as they are saved, shared by the workspace and the chat page. */

export type Package = { id: string; name: string; category: string; method: string; tenderDate: string; conversation?: TenderTurn[] };
export type FollowedPackage = Pick<Package, "id" | "name" | "category"> & {
  plan?: TrackedPlan;
  review?: PackageReviewSummary & { query: string };
};
export type Project = { id: string; name: string; reference: string; country?: string; archived?: boolean; pinned?: boolean; monitoring?: true; catalog?: CatalogProject; packages: Package[]; followedPackages?: FollowedPackage[] };

/** PRISM once offered a made-up "Rural roads improvement" project. These are the packages it came with. */
const samplePackages = ["roads", "supervision", "equipment", "drainage-culverts", "materials-testing"];

/** Drops a saved sample project. Packages that a person added to it stay, in a project of their own. */
function withoutSample(project: Project & { sample?: boolean; sampleVersion?: number }): Project[] {
  const { sample, packages, id, name, country, archived, pinned } = project;
  if (!sample) return [project];
  const own = packages.filter((item) => !samplePackages.includes(item.id));
  return own.length ? [{ id, name, reference: "", country, archived, pinned, packages: own }] : [];
}

export function readStorage() {
  try {
    return readUserValue(storageKey) ?? "[]";
  } catch {
    return null;
  }
}

export function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(storageKey, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(storageKey, listener);
  };
}

export function readProjects(raw: string | null): Project[] {
  if (raw === null) throw new Error("Workspace storage is unavailable.");
  const projects: Project[] = JSON.parse(raw);
  if (!Array.isArray(projects)) throw new Error("Invalid workspace data.");
  return projects.flatMap(withoutSample);
}

export function save(update: (current: Project[]) => Project[]) {
  const current = readProjects(readStorage());
  const updated = update(current);
  if (updated === current) return;
  try {
    writeUserValue(storageKey, JSON.stringify(updated));
  } catch {
    throw new Error("Could not save to this browser. Check your browser storage and try again.");
  }
  window.dispatchEvent(new Event(storageKey));
}

/** Adds a project of the source system to the workspace, and returns its name. */
export function addCatalogProject(record: CatalogProject) {
  const reference = record.projectId;
  const name = record.name.trim();
  if (!/^P\d{6}$/.test(reference) || !name) throw new Error("This source project has an invalid ID or name.");
  const country = countryName(record.country.code) || record.country.name;
  const id = crypto.randomUUID();
  save((current) => {
    const existing = current.find((item) => item.reference === reference);
    if (existing?.monitoring) throw new Error("This project is already in the workspace.");
    const linked: Project = existing
      ? { ...existing, monitoring: true, catalog: record, archived: false, country: existing.country || country }
      : { id, name, reference, country, monitoring: true, catalog: record, packages: [] };
    return [linked, ...current.filter((item) => item.id !== existing?.id)];
  });
  return name;
}

/** The packages a page command can open: the drafts, and those of the linked project. */
export async function loadProjectPackages({ name, reference, monitoring, packages: drafts }: Project, signal: AbortSignal) {
  if (!monitoring) return drafts;
  try {
    const response = await fetch("/api/monitoring/projects/" + encodeURIComponent(reference) + "?include=packages", {
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    });
    const record = response.ok ? await response.json() : undefined;
    if (isProjectRecord(record, reference)) return [...drafts, ...record.packageList.map(monitoringPackageDetails)];
  } catch (error) {
    if (signal.aborted) throw error;
  }
  throw new Error(`Could not load packages for ${name}. Try again or give the project ID.`);
}

export const isProjectReference = (reference: string | undefined) => !!reference && /^P\d{6}$/.test(reference);

/** What a chat is about: the page a command opened, or else what it was about before. */
export function chatIdentity(id: string, projects: Project[], current: Omit<ChatIdentity, "id">, destination?: string): ChatIdentity {
  const params = new URLSearchParams(destination?.split("?")[1]);
  const target = projects.find((project) => project.id === params.get("project"));
  if (!target) return { id, ...current };
  const packageId = params.get("package") ?? undefined;
  return {
    id,
    projectId: isProjectReference(target.reference) ? target.reference : undefined,
    packageId: packageId?.startsWith(target.reference + "/") ? packageId : undefined,
    workspaceProjectId: target.id,
    workspacePackageId: packageId,
  };
}

/** Adds a turn to the chat of a draft package. */
export function savePackageTurn(projectId: string, packageId: string, turn: TenderTurn) {
  save((current) => {
    const entry = current.find(({ id }) => id === projectId);
    const item = entry?.packages.find(({ id }) => id === packageId);
    if (!entry || !item) throw new Error("This package is no longer available.");
    const updated = { ...item, conversation: [...(item.conversation ?? []), turn] };
    const packages = entry.packages.map((record) => record.id === item.id ? updated : record);
    return [{ ...entry, packages }, ...current.filter(({ id }) => id !== entry.id)];
  });
}
