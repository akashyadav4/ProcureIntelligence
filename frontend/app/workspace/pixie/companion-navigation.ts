export const packageTabs = ["overview", "plan", "next-steps", "timeline", "map", "comparables", "lessons"] as const;
export const workspaceViews = ["home", "projects", "pinned", "archived", "chats"] as const;
export const navigationTargets = [...workspaceViews, "packages", "documents", "record", ...packageTabs] as const;

export type PackageTab = (typeof packageTabs)[number];
export type NavigationIntent = {
  target: (typeof navigationTargets)[number];
  projectQuery?: string;
  packageQuery?: string;
};

export type NavigationResult = { message: string; href?: string };
type Package = { id: string; name: string };
type Project = { id: string; name: string; reference: string; packages: Package[]; archived?: boolean };

export const packageTabLabels: Record<PackageTab, string> = {
  overview: "Overview",
  plan: "Plan",
  "next-steps": "Next Steps",
  timeline: "Timeline",
  map: "Map",
  comparables: "Comparable packages",
  lessons: "Risks and lessons",
};

const views = {
  home: "Portfolio",
  projects: "Projects",
  pinned: "Pinned projects",
  archived: "Archived projects",
  chats: "Chats",
};

const commands: Partial<Record<string, NavigationIntent["target"]>> = {
  home: "home",
  portfolio: "home",
  projects: "projects",
  "pinned projects": "pinned",
  "archived projects": "archived",
  chats: "chats",
  packages: "packages",
  "procurement plan": "packages",
  documents: "documents",
  "project documents": "documents",
  overview: "overview",
  "package overview": "overview",
  plan: "plan",
  "package plan": "plan",
  "package procurement plan": "plan",
  "this package": "overview",
  "next steps": "next-steps",
  timeline: "timeline",
  map: "map",
  "package map": "map",
  "comparable packages": "comparables",
  comparables: "comparables",
  "risks and lessons": "lessons",
  "risk and lessons": "lessons",
  risks: "lessons",
  lessons: "lessons",
};

const opening = /^(?:(?:please|(?:can|could|would) you) )?(?:open|go to|take me to|switch to|navigate to|show me|show|view) (?:the )?/i;

export function projectUrl(id: string) {
  return `/workspace?project=${encodeURIComponent(id)}`;
}

export function packageTabUrl(url: string, tab: PackageTab) {
  const [path, query] = url.split("?");
  const params = new URLSearchParams(query);
  if (tab === "overview") params.delete("tab");
  else params.set("tab", tab);
  return params.size ? `${path}?${params}` : path;
}

export function readNavigationCommand(question: string): NavigationIntent | undefined {
  const text = question.replace(/[.!?]+$/, "").trim();
  const [, label, query = ""] = text.replace(opening, "").match(/^(.+?)(?:\s+(?:for|of|in)\s+(.+))?$/i) ?? [];
  if (!label) return;
  const command = Object.hasOwn(commands, label.toLowerCase()) ? commands[label.toLowerCase()] : undefined;
  const target = label.toLowerCase() === "procurement plan" && /^(?:this|the current) package$/i.test(query)
    ? "plan" : command;
  if (!target || (query && Object.hasOwn(views, target))) return;
  const specified = query && !/^(?:(?:this|the current) (?:project|package|procurement|contract)|here)$/i.test(query);
  if (!specified) return { target };
  return target === "packages" || target === "documents" || /^p\d{6}$/i.test(query)
    ? { target, projectQuery: query }
    : { target, packageQuery: query };
}

export function isNavigationRequest(question: string) {
  return /^(?:(?:please|(?:can|could|would) you) )?(?:open|go to|take me to|switch to|navigate to)\b/i.test(question);
}

function normalize(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function matching<T>(entries: T[], query: string, fields: (entry: T) => string[]) {
  const text = normalize(query);
  if (!text) return [];
  const ranked = entries.map((entry) => ({ entry, values: fields(entry).map(normalize) }));
  const exact = ranked.filter(({ values }) => values.includes(text));
  return (exact.length ? exact : ranked.filter(({ values }) =>
    values.some((value) => text.split(" ").every((word) => value.includes(word))))).map(({ entry }) => entry);
}

function choiceMessage(kind: string, names: string[]) {
  return `Which ${kind} do you mean? ${names.slice(0, 4).join("; ")}${names.length > 4 ? "; or give the exact ID" : ""}.`;
}

export async function resolveNavigation(intent: NavigationIntent, {
  projects, currentProjectId, currentPackageId, loadPackages,
}: {
  projects: Project[];
  currentProjectId?: string;
  currentPackageId?: string;
  loadPackages: (project: Project) => Promise<Package[]>;
}): Promise<NavigationResult> {
  const { target, packageQuery } = intent;
  const workspaceView = workspaceViews.find((view) => view === target);
  if (workspaceView) {
    return { href: { home: "/portfolio", chats: "/assistant", projects: "/workspace" }[workspaceView as string] ?? `/workspace?view=${workspaceView}`, message: `Opened ${views[workspaceView]}.` };
  }

  const activeProjects = projects.filter((project) => !project.archived || project.id === currentProjectId);
  const currentProject = activeProjects.find(({ id }) => id === currentProjectId);
  const isProjectView = target === "packages" || target === "documents";
  const projectFromPackage = packageQuery?.match(/^p\d{6}(?=\/)/i)?.[0];
  const projectQuery = intent.projectQuery || projectFromPackage;
  const projectMatches = (query: string) => matching(activeProjects, query, ({ id, name, reference }) => [name, reference, id]);
  const scope = projectQuery ? projectMatches(projectQuery) : activeProjects;
  if (projectQuery && scope.length !== 1) {
    return { message: scope.length
      ? choiceMessage("project", scope.map(({ name, reference }) => reference ? `${name} (${reference})` : name))
      : `I could not find a workspace project that matches “${projectQuery}”.` };
  }

  const scopedProject = projectQuery ? scope[0] : currentProject;
  if (isProjectView) {
    if (!scopedProject) return { message: "Which project? Give its name or ID." };
    const label = target === "documents" ? "documents" : "packages";
    return { href: projectUrl(scopedProject.id) + (target === "documents" ? "&tab=documents" : ""), message: `Opened ${label} for ${scopedProject.name}.` };
  }

  const tab = packageTabs.find((view) => view === target) ?? "overview";
  const packageResult = (project: Project, item: Package): NavigationResult => ({
    href: packageTabUrl(`${projectUrl(project.id)}&package=${encodeURIComponent(item.id)}`, tab),
    message: `Opened ${packageTabLabels[tab]} for ${item.name}.`,
  });

  if (!packageQuery) {
    if (target === "record" && scopedProject) return { href: projectUrl(scopedProject.id), message: `Opened ${scopedProject.name}.` };
    if (scopedProject && scopedProject === currentProject && currentPackageId) {
      const packages = await loadPackages(scopedProject);
      const item = packages.find(({ id }) => id === currentPackageId);
      if (item) return packageResult(scopedProject, item);
    }
    return { message: "Which procurement package? Give its name or ID." };
  }

  if (target === "record" && !projectQuery) {
    const records = projectMatches(packageQuery);
    if (records.length === 1) return { href: projectUrl(records[0].id), message: `Opened ${records[0].name}.` };
    if (records.length > 1) return { message: choiceMessage("project", records.map(({ name, reference }) => reference ? `${name} (${reference})` : name)) };
  }

  const loadEntries = async (project: Project) => (await loadPackages(project)).map((item) => ({ project, item }));
  const findPackages = (entries: Awaited<ReturnType<typeof loadEntries>>) => matching(entries, packageQuery, ({ item }) => [item.name, item.id, item.id.split("/").at(-1) ?? ""]);
  const nearby = scopedProject ? findPackages(await loadEntries(scopedProject)) : [];
  const matches = nearby.length || projectQuery ? nearby : findPackages((await Promise.all(
    scope.filter((project) => project !== scopedProject).map(loadEntries),
  )).flat());
  if (matches.length === 1) return packageResult(matches[0].project, matches[0].item);
  return { message: matches.length
    ? choiceMessage("package", matches.map(({ project, item }) => `${item.name} in ${project.name} (${item.id})`))
    : `I could not find a workspace package that matches “${packageQuery}”.` };
}
