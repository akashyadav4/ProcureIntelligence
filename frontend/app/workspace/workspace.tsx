"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Archive, ArrowLeft, ArrowRight, BellRing, CalendarDays, Check, CircleAlert, ChevronRight, ClipboardCheck, ClipboardList, FileText, Folder, FolderOpen, HardHat, Inbox, MessagesSquare, Package as PackageIcon, PanelLeft, Pencil, Plus, Sparkles, Star, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { PrismMark } from "@/components/prism-mark";
import { Button } from "@/components/ui/button";
import { AvailableProjects } from "./projects/available-projects";
import { ProjectCatalog } from "./projects/project-catalog";
import { ApiResponse, MonitoringState, SourceValue } from "./monitoring/monitoring-detail";
import {
  countryName, formatDate, formatUsd, isCatalogProject, isProjectDocument, isProjectRecord, lifecycle, monitoringPackageDetails, packageStage,
  type CatalogProject, type PackageRecord, type PackageSummary, type ProjectCatalogData, type ProjectRecord,
} from "./monitoring/monitoring-data";
import { useMonitoring } from "./monitoring/use-monitoring";
import { ProjectCard } from "./projects/project-card";
import { summarizeProjectWork } from "./projects/project-card-data";
import { ProjectDocuments } from "./projects/project-documents";
import { Planning } from "./planning/planning";
import { planningUrl } from "./planning/plan-data";
import { WorkspaceLoading } from "./workspace-loading";
import { WorkspaceCompanion } from "./pixie/workspace-companion";
import { packageTabs, packageTabUrl, projectUrl, resolveNavigation, type NavigationIntent, type PackageTab } from "./pixie/companion-navigation";
import { saveChatTurn, updatePixiePreferences, usePixiePreferences, useWorkspaceChats, type PixiePreferences } from "./pixie/workspace-chats";
import { usePixieSpeech, type PixieSpeech } from "./pixie/pixie-voice";
import { ChatHistory, chatUrl, type WorkspaceArea } from "./navigation/workspace-navigation";
import { WorkspaceSearch } from "./navigation/workspace-search";
import { WorkspaceMenu } from "./navigation/workspace-menu";
import { rememberWork } from "./home/recent-work";
import { workspaceKey as storageKey } from "./demo-account/demo-state";
import { useDemoProfile } from "./demo-account/demo-storage";
import { addCatalogProject, chatIdentity, isProjectReference, loadProjectPackages, readProjects, readStorage, save, savePackageTurn, subscribe, type Package, type Project } from "./workspace-projects";
import { PackageDetail } from "./packages/package-detail";
import { packageActionsQuery, usePackageReview, useTrackedPackages } from "./packages/use-tracked-packages";
import { readPackageActions } from "./packages/package-review-data";
import { AttentionRows, FullAttentionList } from "./home/home-attention-list";
import { attentionUrl, rankAttentionPackages, readAttentionFilters } from "./home/home-attention-data";
import { procurementTimelineSchema, type ProcurementTimeline } from "./packages/package-timeline-data";

import { trackedPlan } from "./home/home-tender-data";
import type { PackageEvidence } from "./packages/package-risks-and-lessons";
import type { TenderTurn } from "./pixie/tender-conversation";

type PackageListItem = Package & { monitoring?: PackageSummary };
function missingDetails(item: Package) {
  return [!item.method && "method", !item.tenderDate && "tender date"].filter(Boolean).join(" and ");
}

function homePackageUrl(projectId: string, packageId: string, tab: PackageTab) {
  return packageTabUrl(`${projectUrl(projectId)}&package=${encodeURIComponent(packageId)}`, tab);
}

function WorkspaceHome({ projects, profileName, error, showAllAttention, today, tracked }: {
  projects: Project[];
  profileName?: string;
  error: string;
  showAllAttention: boolean;
  today: Date;
  tracked: ReturnType<typeof useTrackedPackages>;
}) {
  const firstDate = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const { followed, uncheckedCount, pendingCount, failedCount, retry } = tracked;
  const attention = rankAttentionPackages(followed);
  const attentionChecks = uncheckedCount > 0 && <div className="workspace-home-check workspace-attention-checks">
    <p role="status">
      {pendingCount > 0 && `Checking Next Steps for ${pendingCount} ${pendingCount === 1 ? "package" : "packages"}…`}
      {pendingCount > 0 && failedCount > 0 && " "}
      {failedCount > 0 && `Could not check ${failedCount} ${failedCount === 1 ? "package" : "packages"}.`}
    </p>
    {failedCount > 0 && <Button variant="outline" type="button" onClick={retry}>Retry checks</Button>}
  </div>;
  const attentionPackageUrl = (projectId: string, packageId: string) => homePackageUrl(projectId, packageId, "next-steps");

  const hour = today.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const trackedKeys = new Set(followed.map(({ project, item }) => `${project.id}/${item.id}`));
  const reviewKeys = new Set(attention.map(({ project, item }) => `${project.id}/${item.id}`));
  const draftDates = projects.flatMap((project) => project.packages.map((item) => {
    const key = `${project.id}/${item.id}`;
    return { project, item, date: item.tenderDate, label: "Tender notice", tracked: trackedKeys.has(key), needsReview: reviewKeys.has(key) };
  }));
  const linkedDates = followed.flatMap(({ project, item, linked, schedule, attentionCount, verifyCount }) =>
    linked && schedule?.kind === "planned"
      ? [{ project, item, date: schedule.date, label: schedule.label, tracked: true, needsReview: !!(attentionCount || verifyCount) }]
      : []);
  const upcoming = [...draftDates, ...linkedDates]
    .filter(({ date }) => Date.parse(date) >= firstDate)
    .sort((a, b) => a.date.localeCompare(b.date));
  const dateRows = upcoming.slice(0, 6);
  const todayLabel = today.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const stats = [
    { label: "Tracked packages", value: followed.length },
    { label: "Need attention", value: attention.length },
    { label: "Upcoming dates", value: upcoming.length },
  ];

  return (
    <div className="workspace-width workspace-content workspace-home-content">
      {error && <p role="alert" className="workspace-error">{error}</p>}
      {showAllAttention ? <FullAttentionList rows={attention}
        projects={[...new Map(followed.map(({ project }) => [project.id, project])).values()]
          .sort((a, b) => a.name.localeCompare(b.name))}
        packageUrl={attentionPackageUrl} checks={attentionChecks} pending={uncheckedCount > 0} /> : <>
        <header className="home-hero">
          <div className="home-hero-text">
            <p className="home-hero-date">{greeting}{profileName && `, ${profileName}`} · {todayLabel}</p>
            <h1 className="workspace-home-greeting">Portfolio</h1>
            <p className="home-hero-lead">The packages you track across your projects: what needs attention and what comes next.</p>
          </div>
          <dl className="home-stats">
            {stats.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </header>
        <div className="workspace-home-sections">
          <section className="workspace-home-section home-card home-card-wide" aria-labelledby="home-attention" data-view="next-steps">
            <div className="home-card-heading">
              <span className="home-card-icon" data-tone="alert"><BellRing size={18} aria-hidden="true" /></span>
              <h2 id="home-attention">Packages that need your attention</h2>
              {attention.length > 0 && <span className="home-card-count">{attention.length}</span>}
            </div>
            {attention.length > 0 ? <>
              <AttentionRows rows={attention.slice(0, 3)} packageUrl={attentionPackageUrl} />
              {attention.length > 3 && <Link className="workspace-attention-link" href={`${attentionUrl()}#attention-list`}>
                View all {attention.length} packages <ArrowRight size={16} aria-hidden="true" />
              </Link>}
            </> : uncheckedCount === 0 && <div className="workspace-home-empty workspace-home-attention-empty">
              <p>{followed.length > 0 && "No tracked packages need attention. "}Open a package and select <strong>+</strong> to track it.</p>
              <Button asChild variant="outline"><Link href="/workspace">Browse packages <ArrowRight aria-hidden="true" /></Link></Button>
            </div>}
            {attentionChecks}
          </section>
          <section className="workspace-home-section home-card home-card-wide" aria-labelledby="home-dates" data-view="timeline">
            <div className="home-card-heading">
              <span className="home-card-icon"><CalendarDays size={18} aria-hidden="true" /></span>
              <h2 id="home-dates">Important dates</h2>
              {upcoming.length > 0 && <span className="home-card-count">{upcoming.length}</span>}
            </div>
            <div id="home-date-results">
              {dateRows.length ? <ul className="workspace-home-list">
                {dateRows.map(({ project, item, date, label, needsReview }) => {
                  const row = <>
                    <time className="workspace-home-date" dateTime={date} aria-label={formatDate(date)}>
                      <span>{new Date(date.slice(0, 10)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}</span>
                      {new Date(date.slice(0, 10)).getUTCDate()}
                    </time>
                    <span className="workspace-home-package">
                      <strong>{item.name}</strong>
                      <span>{label} · {project.name}{needsReview && " · Open Next Steps"}</span>
                    </span>
                    <ChevronRight size={16} className="workspace-home-arrow" aria-hidden="true" />
                  </>;
                  return (
                    <li key={`${project.id}/${item.id}`}>
                      <Link className="workspace-home-row" href={homePackageUrl(project.id, item.id, needsReview ? "next-steps" : "timeline")}>{row}</Link>
                    </li>
                  );
                })}
              </ul> : <p className="workspace-home-empty">No upcoming dates on record.</p>}
            </div>
          </section>
        </div>
      </>}
    </div>
  );
}

function field(data: FormData, name: string) {
  return String(data.get(name) ?? "").trim();
}

function WorkspaceForm({ title, action, onCancel, onSave, children }: {
  title: string;
  action: string;
  onCancel: () => void;
  onSave: (data: FormData) => void;
  children: ReactNode;
}) {
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      onSave(new FormData(event.currentTarget));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save. Try again.");
    }
  }

  return (
    <form className="workspace-form" onSubmit={submit} aria-label={title}>
      <h2>{title}</h2>
      <div className="workspace-fields">{children}</div>
      {error && <p role="alert" className="workspace-error">{error}</p>}
      <div className="workspace-actions">
        <Button type="submit">{action}</Button>
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="workspace-empty">
      <span className="workspace-icon">{icon}</span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

function ProjectNavigation({ projects, project, section, view, signedIn }: {
  projects: Project[];
  signedIn: boolean;
  project?: Project;
  section: "packages" | "package" | "planning" | "documents";
  view: string;
}) {
  const active = projects.filter((item) => !item.archived);
  const recent = active.filter((item) => item.id !== project?.id).slice(0, 5);

  return (
    <nav className="workspace-nav-projects" aria-label="Project navigation">
      {project && <section className="workspace-nav-group workspace-active-project">
        <h2>Active project</h2>
        <p className="workspace-active-project-name"><FolderOpen size={16} aria-hidden="true" />{project.name}</p>
        <ul>
          <li><Link href={projectUrl(project.id)} aria-current={section === "package" ? "location" : section === "packages" ? "page" : undefined}>
            <ClipboardList size={16} aria-hidden="true" /> Packages
          </Link></li>
          <li><Link href={planningUrl(project.id)} aria-current={section === "planning" ? "page" : undefined}>
            <ClipboardCheck size={16} aria-hidden="true" /> Planning
          </Link></li>
          <li><Link href={projectUrl(project.id) + "&tab=documents"} aria-current={section === "documents" ? "page" : undefined}>
            <FileText size={16} aria-hidden="true" /> Documents
          </Link></li>
        </ul>
      </section>}
      {recent.length > 0 && <details className="workspace-nav-group" open>
        <summary>Recent projects <ChevronRight size={13} aria-hidden="true" /></summary>
        <ul>{recent.map((item) => (
          <li key={item.id}><Link href={projectUrl(item.id)}>
            <Folder size={16} aria-hidden="true" /><span>{item.name}</span>
          </Link></li>
        ))}</ul>
      </details>}
      {!active.length && !project && <p>Your projects will appear here.</p>}
      <div className="workspace-nav-footer">
        <Link href="/workspace?view=archived" aria-current={!project && view === "archived" ? "page" : undefined}><Archive size={17} aria-hidden="true" /> Archived</Link>
        <Link href="/">About PRISM <ArrowRight size={15} aria-hidden="true" /></Link>
        {!signedIn && <div className="workspace-preview-account"><span><PrismMark /></span><div><strong>Preview workspace</strong><small>Saved on this device</small></div></div>}
      </div>
    </nav>
  );
}

function focusWorkspace() {
  window.scrollTo(0, 0);
  document.getElementById("workspace-main")?.focus({ preventScroll: true });
}

const compactWorkspaceQuery = "(max-width: 56rem)";

function subscribeToWorkspaceWidth(listener: () => void) {
  const query = window.matchMedia(compactWorkspaceQuery);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

function isCompactWorkspace() {
  return window.matchMedia(compactWorkspaceQuery).matches;
}

type WorkspaceSidebar = Exclude<WorkspaceArea, "home">;

function WorkspaceScreen({ home, projects, profileName, projectId, navigate, chatId, preferences, speech, collapsedSidebars, toggleSidebar }: {
  home: boolean;
  projects: Project[];
  profileName?: string;
  projectId: string | null;
  navigate: (href: string) => void;
  chatId: string;
  preferences: PixiePreferences;
  speech?: PixieSpeech;
  collapsedSidebars: Record<WorkspaceSidebar, boolean>;
  toggleSidebar: (area: WorkspaceSidebar) => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [form, setForm] = useState<"new" | Package | null>(null);
  const [error, setError] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const compact = useSyncExternalStore(subscribeToWorkspaceWidth, isCompactWorkspace, () => false);
  const railTrigger = useRef<HTMLButtonElement>(null);
  const [sort, setSort] = useState("recent");
  const [notice, setNotice] = useState("");
  const [needsDetails, setNeedsDetails] = useState(false);
  const [stageFilter, setStageFilter] = useState("all");
  const project = projects.find(({ id }) => id === projectId);
  const packageId = searchParams.get("package");
  const tab = searchParams.get("tab");
  const packageTab = packageTabs.find((view) => view === tab) ?? "overview";
  const section = packageId ? "package" : tab === "documents" ? "documents" : tab === "planning" ? "planning" : "packages";
  const savedProjectInfo = project?.catalog?.projectId === project?.reference ? project?.catalog : undefined;
  const linkedReference = project?.monitoring ? project.reference : null;
  const monitoredProject = useMonitoring<ProjectRecord>(linkedReference ? "/projects/" + encodeURIComponent(linkedReference) + "?include=packages" : null);
  const projectRecord = linkedReference && isProjectRecord(monitoredProject.data, linkedReference) ? monitoredProject.data : undefined;
  const procurement = projectRecord?.procurement;
  const documentList = projectRecord?.documents;
  const documents = Array.isArray(documentList) && documentList.every(isProjectDocument) ? documentList : undefined;
  const projectLoadError = monitoredProject.error ?? (monitoredProject.data && !projectRecord ? "The project API returned an unreadable project." : undefined);
  const projectInfo = projectRecord ?? savedProjectInfo;
  const projectClosingDate = projectRecord?.closingDate ?? savedProjectInfo?.closingDate;
  const projectPackageCounts = projectRecord?.procurement.packages ?? savedProjectInfo?.packages;
  const monitoredPackageId = linkedReference && packageId?.startsWith(linkedReference + "/") ? packageId : null;
  const monitoredPackage = useMonitoring<PackageRecord>(monitoredPackageId ? "/package-detail?" + new URLSearchParams({ id: monitoredPackageId }) : null);
  const packageRecord = monitoredPackage.data?.packageId === monitoredPackageId && monitoredPackage.data?.projectId === linkedReference &&
    Array.isArray(monitoredPackage.data.notices) && Array.isArray(monitoredPackage.data.warnings) ? monitoredPackage.data : undefined;
  const activePackage = project?.packages.find(({ id }) => id === packageId);
  const evidenceQuery = project && packageId ? packageActionsQuery(project, packageId) : null;
  const packageDetails = activePackage ?? (packageRecord && monitoringPackageDetails(packageRecord));
  const followedPackage = project?.followedPackages?.find(({ id }) => id === packageId);
  const packageEvidence = useMonitoring<PackageEvidence>(evidenceQuery ? "/risks-and-lessons?" + evidenceQuery : null);
  const timelineRequest = useMonitoring<ProcurementTimeline>(monitoredPackageId ? "/timeline?" + new URLSearchParams({ id: monitoredPackageId }) : null, 95_000);
  const { data: timeline } = procurementTimelineSchema.safeParse(timelineRequest.data);
  const packageTimeline = timeline?.packageId === monitoredPackageId && timeline?.projectId === linkedReference ? timeline : undefined;
  const packageTimelineError = timelineRequest.error ?? (timelineRequest.data && !packageTimeline ? "Could not read the timeline for this package." : undefined);
  const packageActions = usePackageReview(evidenceQuery, followedPackage ? project?.id : undefined, packageId, setError);
  const view = home ? "home" : searchParams.get("view") === "local" ? "all" : searchParams.get("view") ?? "all";
  const area: WorkspaceArea = home ? "home" : !projectId && !searchParams.has("edit") && (view === "home" || view === "chats") ? view : "projects";
  const showAllAttention = searchParams.get("attention") === "all";
  const sidebarCollapsed = area !== "home" && collapsedSidebars[area];
  const drawerOpen = compact && mobileNav;
  const areaLabel = area === "home" ? "Portfolio" : area === "chats" ? "Chat" : "My Workspace";
  const savedChats = useWorkspaceChats();
  const [openedChatId, setOpenedChatId] = useState<string>();
  const packageChats = projects.flatMap((entry) => entry.packages.flatMap((draft) =>
    draft.conversation?.length ? [{ id: `draft:${entry.id}/${draft.id}`, title: draft.name, project: entry, draft }] : []
  ));
  const selectedDraftChat = packageChats.find((chat) => chat.id === chatId);
  const savedChat = savedChats.find((chat) => chat.id === chatId);
  const chatProject = project ?? selectedDraftChat?.project ?? projects.find((item) =>
    item.id === (savedChat?.workspaceProjectId ?? (chatId.startsWith("project:") ? chatId.slice(8) : undefined))
    || (!!savedChat?.projectId && item.reference === savedChat.projectId));
  const chatProjectId = isProjectReference(chatProject?.reference) ? chatProject?.reference : undefined;
  const chatPackageId = project ? monitoredPackageId ?? undefined : savedChat?.packageId;
  const chatDraft = project ? activePackage : selectedDraftChat?.draft
    ?? chatProject?.packages.find(({ id }) => id === savedChat?.workspacePackageId);
  const [projectMode, setProjectMode] = useState<"catalog" | "draft" | null>(null);
  const addTrigger = useRef<HTMLButtonElement | null>(null);
  const editProject = projects.find((item) => item.id === searchParams.get("edit"));
  const editing = typeof form === "object" ? form : null;
  const incomplete = project?.packages.filter(missingDetails) ?? [];
  const livePackages = projectRecord?.packageList ?? [];
  const stages = new Set(livePackages.map(packageStage));
  const allPackages: PackageListItem[] = [
    ...livePackages.map((record) => ({ ...monitoringPackageDetails(record), monitoring: record })),
    ...(project?.packages ?? []),
  ];
  const packages: PackageListItem[] = needsDetails ? incomplete : stageFilter === "all" ? allPackages : allPackages.filter((item) =>
    item.monitoring && (packageStage(item.monitoring) ?? "other") === stageFilter);
  const searchProjects = project && projectRecord
    ? projects.map((item) => item.id === project.id ? { ...item, packages: allPackages } : item)
    : projects;
  const activeProjects = projects.filter((item) => !item.archived);
  const visibleProjects = projects.filter((item) =>
    (view === "archived" ? item.archived : !item.archived) &&
    (view !== "pinned" || item.pinned));
  const today = new Date();
  const dateKey = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())).toISOString().slice(0, 10);
  const showProjectGallery = area === "projects" && !projectId && !editProject;
  const tracked = useTrackedPackages(area === "home" ? activeProjects
    : showProjectGallery && view !== "archived" ? visibleProjects : [], dateKey);
  const showCatalog = projectMode === "catalog" || showProjectGallery;
  const catalog = useMonitoring<ProjectCatalogData>(showCatalog ? "/projects" : null);
  const projectList = catalog.data?.projects;
  const catalogProjects = Array.isArray(projectList) && projectList.every(isCatalogProject) ? projectList : undefined;
  const catalogError = catalog.error ?? (catalog.data && !catalogProjects ? "The project API returned an unreadable list." : undefined);
  const catalogById = new Map(catalogProjects?.map((record) => [record.projectId, record]));
  const linkedReferences = projects.filter((item) => item.monitoring).map((item) => item.reference);

  if (sort === "name") visibleProjects.sort((a, b) => a.name.localeCompare(b.name));
  const nextTender = project?.packages.map((item) => item.tenderDate).filter(Boolean).sort()[0];

  function openProjectCatalog(trigger: HTMLButtonElement) {
    addTrigger.current = trigger;
    setProjectMode("catalog");
  }

  function finishAddingProject(name: string) {
    setProjectMode(null);
    setNotice(`${name} added to the workspace.`);
    if (view !== "all") router.replace("/workspace");
  }

  function linkProject(record: CatalogProject) {
    finishAddingProject(addCatalogProject(record));
  }

  /** A project of the source system opens in one step: it joins the workspace, then its page opens. */
  function openCatalogProject(record: CatalogProject) {
    try {
      addCatalogProject(record);
      const added = readProjects(readStorage()).find((item) => item.reference === record.projectId);
      if (added) router.push(projectUrl(added.id));
      setError("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not open the project. Check your browser storage.");
    }
  }

  function togglePin() {
    if (!project) return;
    save((current) => current.map((item) => item.id === project.id ? { ...item, pinned: !item.pinned } : item));
  }

  function toggleFollowedPackage() {
    if (!project || !packageDetails) return;
    const { id, name, category } = packageDetails;
    const checked = evidenceQuery ? readPackageActions(id, packageActions.data) : undefined;
    const review = evidenceQuery && checked ? { query: evidenceQuery, ...checked.summary } : undefined;
    const plan = packageTimeline?.packageId === id ? trackedPlan(packageTimeline) : undefined;
    try {
      save((current) => {
        const entry = current.find((item) => item.id === project.id);
        if (!entry) throw new Error("This project is no longer available.");
        const followed = entry.followedPackages ?? [];
        const updated = followed.some((item) => item.id === id)
          ? followed.filter((item) => item.id !== id)
          : [...followed, { id, name, category, review, plan }];
        return current.map((item) => item.id === entry.id ? { ...entry, followedPackages: updated } : item);
      });
      setError("");
    } catch {
      setError("Could not update the tracked package. Check your browser storage.");
    }
  }

  function refreshNextSteps() {
    if (evidenceQuery) packageActions.retry();
    else window.dispatchEvent(new Event(storageKey));
  }

  function addProject(data: FormData) {
    saveProjectDetails({ name: field(data, "name"), reference: field(data, "reference").toUpperCase(), country: field(data, "country") });
  }

  function saveProjectDetails({ name, reference, country }: { name: string; reference: string; country: string }) {
    if (!name) throw new Error("Enter a project name.");
    const id = editProject?.id ?? crypto.randomUUID();
    save((current) => {
      if (reference && current.some((item) => item.reference === reference && item.id !== id)) {
        throw new Error("A project with this ID is already in the workspace.");
      }
      const existing = current.find((item) => item.id === id);
      return [{ ...existing, id, name, reference, country, packages: existing?.packages ?? [] }, ...current.filter((item) => item.id !== id)];
    });
    if (editProject) router.replace(projectUrl(id));
    else finishAddingProject(name);
  }

  function savePackage(data: FormData) {
    if (!project) return;
    const name = field(data, "name");
    if (!name) throw new Error("Enter a package name.");
    const item = {
      id: editing?.id ?? crypto.randomUUID(),
      name,
      category: field(data, "category"),
      method: field(data, "method"),
      tenderDate: field(data, "tenderDate"),
    };
    save((current) => {
      const entry = current.find(({ id }) => id === project.id);
      if (!entry) throw new Error("This project is no longer available.");
      const packages = editing
        ? entry.packages.map((existing) => existing.id === item.id ? { ...existing, ...item } : existing)
        : [...entry.packages, item];
      return [{ ...entry, packages }, ...current.filter(({ id }) => id !== project.id)];
    });
    setForm(null);
  }

  function saveWorkspaceTurn(turn: TenderTurn, destination?: string) {
    if (selectedDraftChat) savePackageTurn(selectedDraftChat.project.id, selectedDraftChat.draft.id, turn);
    else saveChatTurn(chatIdentity(chatId, projects, {
      projectId: chatProjectId, packageId: chatPackageId, workspaceProjectId: chatProject?.id, workspacePackageId: chatDraft?.id,
    }, destination), turn);
    rememberWork({ kind: "chat", id: chatId });
  }

  function updateProject(item: Project, action: "pin" | "archive") {
    try {
      save((current) => current.map((entry) => entry.id === item.id ? {
        ...entry,
        ...(action === "pin" ? { pinned: !entry.pinned } : { archived: !entry.archived }),
      } : entry));
      setNotice(action === "pin" ? (item.pinned ? "Project unpinned." : "Project pinned.")
        : item.archived ? "Project restored." : "Project archived. Find it in Archived.");
      setError("");
    } catch {
      setError("Could not save the change. Check your browser storage.");
    }
  }

  function changePackageTab(nextTab: PackageTab) {
    const currentUrl = window.location.pathname + window.location.search;
    const href = packageTabUrl(currentUrl, nextTab);
    if (href !== currentUrl) window.history.pushState(null, "", href);
  }

  function findNavigation(intent: NavigationIntent, signal: AbortSignal) {
    const current = chatProject ?? projects.find((item) => item.reference === chatProjectId);
    return resolveNavigation(intent, {
      projects,
      currentProjectId: current?.id,
      currentPackageId: chatDraft?.id ?? chatPackageId,
      loadPackages: async ({ id, packages: drafts }) => {
        const entry = projects.find((item) => item.id === id);
        if (!entry) return drafts;
        return entry.monitoring && entry.id === project?.id && projectRecord ? allPackages : loadProjectPackages(entry, signal);
      },
    });
  }

  function selectChat(id: string) {
    updatePixiePreferences({ chatId: id });
    if (area === "chats") {
      setMobileNav(false);
      window.history.pushState(null, "", chatUrl(id));
    } else {
      setOpenedChatId(id);
    }
  }

  function startChat() {
    selectChat(crypto.randomUUID());
  }

  const chatTitle = selectedDraftChat?.title ?? savedChat?.title;
  const reviewProjectId = !project?.archived ? project?.id : undefined;
  const reviewPackageId = packageDetails?.id;
  const reviewTitle = packageDetails?.name;
  const reviewingChat = !!chatTitle && (area === "chats" || openedChatId === chatId);

  useEffect(() => {
    if (reviewProjectId && reviewPackageId && reviewTitle) {
      rememberWork({ kind: "package", projectId: reviewProjectId, packageId: reviewPackageId, title: reviewTitle, tab: packageTab });
    }
  }, [reviewProjectId, reviewPackageId, reviewTitle, packageTab]);

  useEffect(() => {
    if (reviewingChat) rememberWork({ kind: "chat", id: chatId });
  }, [chatId, reviewingChat]);

  // /workspace?source=P123456&package=… opens a package from another project (a comparable package):
  // it uses that project when it is in the workspace and otherwise adds it from the project catalog.
  const sourceReference = searchParams.get("source");
  const sourceOpening = useRef("");
  useEffect(() => {
    if (!sourceReference || !packageId || sourceOpening.current === sourceReference + packageId) return;
    sourceOpening.current = sourceReference + packageId;
    const packageHref = (id: string) => packageTabUrl(`${projectUrl(id)}&package=${encodeURIComponent(packageId)}`, packageTab);
    const existing = readProjects(readStorage()).find((item) => item.reference === sourceReference && item.monitoring && !item.archived);
    if (existing) {
      router.replace(packageHref(existing.id));
      return;
    }
    (async () => {
      try {
        const response = await fetch(`/api/monitoring/projects/${encodeURIComponent(sourceReference)}`);
        const record: unknown = response.ok ? await response.json() : undefined;
        if (!isProjectRecord(record as ProjectRecord | undefined, sourceReference)) throw new Error("unreadable project");
        const source = record as ProjectRecord;
        const catalog: CatalogProject = {
          projectId: source.projectId, name: source.name, closingDate: source.closingDate, packages: source.procurement.packages,
          country: source.country, commitmentUsd: source.commitmentUsd, approvedOn: source.approvedOn,
          lendingInstrument: source.lendingInstrument, status: source.status, tracked: source.tracked,
        };
        if (!isCatalogProject(catalog)) throw new Error("unreadable project");
        const id = crypto.randomUUID();
        const name = catalog.name.trim();
        const country = countryName(catalog.country.code) || catalog.country.name;
        save((current) => {
          const archived = current.find((item) => item.reference === sourceReference);
          const linked: Project = archived
            ? { ...archived, monitoring: true, catalog, archived: false, country: archived.country || country }
            : { id, name, reference: sourceReference, country, monitoring: true, catalog, packages: [] };
          return [linked, ...current.filter((item) => item.id !== archived?.id)];
        });
        const saved = readProjects(readStorage()).find((item) => item.reference === sourceReference);
        setNotice(`${name} added to the workspace.`);
        router.replace(packageHref(saved?.id ?? id));
      } catch {
        setError("Could not open this package. Try again later.");
      }
    })();
  }, [sourceReference, packageId, packageTab, router]);

  const projectNavigation = <ProjectNavigation projects={projects} project={project} section={section} view={view} signedIn={!!profileName} />;
  const navigation = area !== "home" && <div className="workspace-nav">
    <p className="workspace-sidebar-title">{areaLabel}</p>
    {area === "chats" ? <ChatHistory chats={savedChats} packageChats={packageChats} activeId={chatId} onNew={startChat} /> : projectNavigation}
  </div>;
  const companion = <WorkspaceCompanion key={chatId}
    inline={area === "chats"} draft={chatDraft} history={selectedDraftChat?.draft.conversation ?? savedChat?.turns} saveTurn={saveWorkspaceTurn}
    projectId={chatProjectId} packageId={chatPackageId} hasProject={!!chatProject}
    hasPackage={!!(chatDraft || chatPackageId)} findNavigation={findNavigation} navigate={navigate}
    speech={speech} preferences={preferences} chats={[...savedChats, ...packageChats]} activeChatId={chatId}
    initiallyOpen={openedChatId === chatId} onMinimize={() => setOpenedChatId(undefined)}
    onSelectChat={selectChat} onNewChat={startChat} />;

  const projectDetailsForm = (
    <WorkspaceForm key={editProject?.id ?? "new-project"} title="Project details"
              action={editProject ? "Save changes" : "Add project"} onSave={addProject} onCancel={() => editProject ? router.replace("/workspace") : setProjectMode("catalog")}>
              <label>Project name<input name="name" defaultValue={editProject?.name} maxLength={150} required autoFocus /></label>
              <label>Project ID {!editProject?.monitoring && <span>(optional)</span>}<input name="reference" defaultValue={editProject?.reference} placeholder="P123456" maxLength={30} readOnly={!!editProject?.monitoring} /></label>
              <label>Country <span>(optional)</span><input name="country" defaultValue={editProject?.country} maxLength={80} /></label>
            </WorkspaceForm>
  );

  const packageEditField = editing && activePackage?.id === editing.id && packageTab === "next-steps"
    ? !editing.category?.trim() ? "category" : !editing.method?.trim() ? "method" : "tenderDate"
    : "name";
  const packageEditor = form && (
    <WorkspaceForm key={editing?.id ?? "new-package"} title={editing ? "Edit package" : "New package"}
      action={editing ? "Save changes" : "Add package"} onSave={savePackage} onCancel={() => setForm(null)}>
      <label>Package name<input name="name" defaultValue={editing?.name} maxLength={150} required autoFocus={packageEditField === "name"} /></label>
      <label>Category<select name="category" defaultValue={editing?.category} autoFocus={packageEditField === "category"} required>
        <option>Goods</option><option>Works</option><option>Consulting services</option><option>Non-consulting services</option>
      </select></label>
      <label>Procurement method <span>(optional)</span><input name="method" defaultValue={editing?.method} maxLength={80} autoFocus={packageEditField === "method"} /></label>
      <label>Planned tender date <span>(optional)</span><input type="date" name="tenderDate" defaultValue={editing?.tenderDate} autoFocus={packageEditField === "tenderDate"} /></label>
    </WorkspaceForm>
  );

  return (<>
    <div className="workspace-shell" data-area={area} data-sidebar-collapsed={sidebarCollapsed}>
      {area === "projects" ? <WorkspaceMenu inside={!!projectId || !!editProject}>{projectNavigation}</WorkspaceMenu> : navigation && <aside id="workspace-sidebar" aria-label={areaLabel} className="workspace-sidebar" hidden={sidebarCollapsed}>{navigation}</aside>}
      <main id="workspace-main" className="workspace-main" tabIndex={-1}>
        {/* Portfolio has no top bar: the WBG Prism bar above already names it. */}
        {area !== "home" && <header className="workspace-topbar">
          <div className="workspace-width workspace-topbar-inner">
          {/* The WBG Prism bar carries the sections, so the workspace has no icon rail;
              this button shows or hides the chats sidebar on wide screens. The projects menu has its own. */}
          {area === "chats" && !compact && <button type="button" ref={railTrigger} className="workspace-sidebar-toggle"
            aria-expanded={!sidebarCollapsed} aria-controls="workspace-sidebar" onClick={() => toggleSidebar(area)}
            aria-label={sidebarCollapsed ? "Show chat history" : "Hide chat history"}
            title={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}><PanelLeft size={20} aria-hidden="true" /></button>}
          {navigation && <Dialog.Root open={drawerOpen} onOpenChange={setMobileNav}>
            <Dialog.Trigger className="workspace-mobile-toggle" aria-controls={drawerOpen ? "workspace-mobile-sidebar" : undefined}
              aria-label={area === "chats" ? "Open chat history" : "Open project navigation"}><PanelLeft size={20} aria-hidden="true" /></Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="ui-dialog-overlay workspace-drawer-overlay" />
              <Dialog.Content id="workspace-mobile-sidebar" className="workspace-drawer" onCloseAutoFocus={(event) => {
                if (railTrigger.current) {
                  event.preventDefault();
                  railTrigger.current.focus();
                }
              }} onClick={(event) => {
                if (event.target instanceof Element && event.target.closest("a")) setMobileNav(false);
              }}>
                <Dialog.Title className="sr-only">{area === "chats" ? "Chat history" : "Project navigation"}</Dialog.Title>
                <Dialog.Description className="sr-only">{area === "chats" ? "Start a chat or open a saved conversation." : "Open a project, its packages, or its documents."}</Dialog.Description>
                <Dialog.Close className="workspace-drawer-close" aria-label="Close navigation"><X size={20} /></Dialog.Close>
                {navigation}
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>}
          {area === "chats" && <span className="workspace-area-label"><MessagesSquare size={16} aria-hidden="true" /> {areaLabel}</span>}
          {area === "projects" && <>
            <Link href="/workspace"><Folder size={16} aria-hidden="true" /> Projects</Link>
            {project && <>
              <ChevronRight size={14} aria-hidden="true" />
              {packageId ? <Link className="workspace-project-crumb" href={projectUrl(project.id)}>{project.name}</Link> : <span>{project.name}</span>}
            </>}
            {project && packageId && <><ChevronRight size={14} aria-hidden="true" /><span>Package</span></>}
          </>}
          {area !== "chats" && <WorkspaceSearch projects={searchProjects} />}
          {preferences.miniHidden && <button type="button" className="workspace-show-pixie" data-show-pixie aria-label="Show Pixie" title="Show Pixie" onClick={() => {
            updatePixiePreferences({ miniHidden: false });
            requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".prism-companion")?.focus());
          }}><Sparkles size={20} aria-hidden="true" /></button>}
          </div>
        </header>}
        {tracked.loaders}
        {area === "home" && <WorkspaceHome today={today} tracked={tracked} projects={activeProjects} profileName={profileName}
          error={error} showAllAttention={showAllAttention} />}
        {area === "chats" && <div className="workspace-width workspace-chat-content">
          <div className="workspace-chat-heading">
            <h1 className={chatTitle ? "workspace-chat-title" : "sr-only"}>{chatTitle ?? "New chat"}</h1>
            <button type="button" className="workspace-chat-new" aria-label="New chat" title="New chat" onClick={startChat}><Plus size={21} aria-hidden="true" /></button>
          </div>
          {companion}
        </div>}
        {area === "projects" && <div className="workspace-width workspace-content">
          {!activePackage && !monitoredPackageId && <div className="workspace-intro">
            <div className="workspace-heading">
              {project && <span className="workspace-project-mark">{packageId
                ? <ClipboardList size={25} aria-hidden="true" /> : <FolderOpen size={25} aria-hidden="true" />}</span>}
              <div>
              <h1>{packageId && project ? "Package unavailable"
                : project?.name ?? (projectId ? "Project unavailable" : editProject ? "Edit project" : view === "pinned" ? "Pinned projects" : view === "archived" ? "Archived projects" : "Projects")}</h1>
              <p>{packageId && project ? "This package is unavailable in this project."
                : project ? ([project.country, project.reference, projectRecord?.status ?? savedProjectInfo?.status,
                  projectClosingDate && "Closes " + formatDate(projectClosingDate)].filter(Boolean).join(" · ") || "Project procurement plan")
                : projectId ? "This project is unavailable in this browser."
                : "Your projects, with their packages, plans, and documents."}</p>
              </div>
            </div>
            {!projectId && !editProject && <Button type="button" onClick={(event) => openProjectCatalog(event.currentTarget)}><Plus /> Add project</Button>}
            {project && !packageId && <Button type="button" variant="outline" aria-pressed={!!project.pinned}
              onClick={() => { try { togglePin(); setError(""); } catch { setError("Could not save the pin. Check your browser storage."); } }}>
              <Star fill={project.pinned ? "currentColor" : "none"} /> {project.pinned ? "Pinned" : "Pin project"}
            </Button>}
          </div>}
          {error && <p role="alert" className="workspace-error">{error}</p>}
          {editProject && projectDetailsForm}
          <Dialog.Root open={projectMode !== null} onOpenChange={(open) => { if (!open) setProjectMode(null); }}>
            <Dialog.Overlay className="workspace-search-overlay" />
            <Dialog.Content className="workspace-add-dialog" onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (addTrigger.current?.isConnected) addTrigger.current.focus();
              else document.querySelector<HTMLButtonElement>(".workspace-intro > button")?.focus();
            }}>
              <Dialog.Title>{projectMode === "draft" ? "Create a draft project" : "Add a project"}</Dialog.Title>
              <Dialog.Description className="sr-only">Add a project to your workspace.</Dialog.Description>
              <Dialog.Close asChild><button type="button" className="workspace-add-close" aria-label="Close project dialog"><X size={20} aria-hidden="true" /></button></Dialog.Close>
              {projectMode === "catalog"
                ? <ProjectCatalog projects={catalogProjects} retry={catalog.retry}
                    loadError={catalogError}
                    references={linkedReferences}
                    onAdd={linkProject} onCreateDraft={() => setProjectMode("draft")} />
                : projectDetailsForm}
            </Dialog.Content>
          </Dialog.Root>
          {notice && <p className="workspace-notice" role="status">{notice}</p>}
          {!projectId && !editProject && (
            <>
              {visibleProjects.length > 1 && <div className="project-gallery-controls">
                <label className="project-sort"><span>Sort by</span><select aria-label="Sort projects" value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="recent">Recently updated</option><option value="name">Name</option>
                </select></label>
              </div>}
              {activeProjects.length > 0 || view === "archived" ? (
                <section aria-label="Projects">
                  {visibleProjects.length > 0 ? <ul className="project-gallery">
                    {visibleProjects.map((item) => <li key={item.id}>
                      <ProjectCard project={item} catalogProject={item.monitoring ? catalogById.get(item.reference) : undefined}
                        today={dateKey} work={summarizeProjectWork(tracked.followed.filter(({ project }) => project.id === item.id), dateKey)}
                        onPin={() => updateProject(item, "pin")}
                        onArchive={() => updateProject(item, "archive")}
                        onRename={() => router.push(`/workspace?edit=${encodeURIComponent(item.id)}`)} />
                    </li>)}
                  </ul> : <div className="project-gallery-empty">
                    <FolderOpen size={26} aria-hidden="true" />
                    <h2>{view === "archived" ? "No archived projects" : "No pinned projects"}</h2>
                    <p>{view === "archived" ? "Archived projects stay here until you restore them." : "Pin a project to see it here."}</p>
                  </div>}
                </section>
              ) : catalogProjects?.every(({ projectId }) => linkedReferences.includes(projectId)) && (
                <div className="project-empty-state">
                  <span className="project-empty-icon" aria-hidden="true"><Inbox size={22} /></span>
                  <h2>No projects yet</h2>
                  <p>PRISM has no projects to show yet. Add a draft project to get started.</p>
                  <Button type="button" onClick={(event) => openProjectCatalog(event.currentTarget)}><Plus /> Add project</Button>
                </div>
              )}
              {view === "all" && <AvailableProjects projects={catalogProjects?.filter(({ projectId }) => !linkedReferences.includes(projectId))}
                first={activeProjects.length === 0} error={catalogError} retry={catalog.retry} onOpen={openCatalogProject} />}
            </>
          )}
          {packageId && showAllAttention && <Link className="workspace-attention-link workspace-attention-return"
            href={`${attentionUrl(readAttentionFilters(searchParams))}#attention-list`}>
            <ArrowLeft size={16} aria-hidden="true" /> Back to packages that need attention
          </Link>}
          {activePackage && <PackageDetail key={activePackage.id} details={activePackage}
            view={packageTab} onViewChange={changePackageTab}
            followed={!!followedPackage} onToggleFollow={toggleFollowedPackage} onRefresh={refreshNextSteps}
            onEdit={() => setForm(activePackage)} editor={editing?.id === activePackage.id ? packageEditor : undefined} />}
          {monitoredPackageId && (packageRecord
            ? <PackageDetail key={packageRecord.packageId} details={monitoringPackageDetails(packageRecord)}
                monitoring={packageRecord} followed={!!followedPackage}
                onToggleFollow={toggleFollowedPackage} onRefresh={refreshNextSteps}
                procurementTimelineRequest={{ data: packageTimeline, error: packageTimelineError, retry: timelineRequest.retry }}
                documents={documents} actionsRequest={packageActions} evidenceRequest={packageEvidence} view={packageTab} onViewChange={changePackageTab} />
            : <MonitoringState resource="package" retry={monitoredPackage.retry}
                error={monitoredPackage.error ?? (monitoredPackage.data ? "The monitoring API returned an unreadable package." : undefined)} />
          )}
          {project && section === "planning" && <Planning linked={!!linkedReference}
            project={project} />}
          {project && section === "documents" && (
            <section className="project-documents" aria-labelledby="project-documents-title">
              <h2 id="project-documents-title">Documents</h2>
              {linkedReference && !projectRecord
                ? <MonitoringState resource="project documents" retry={monitoredProject.retry} error={projectLoadError} />
                : projectRecord && !documents
                  ? <MonitoringState resource="project documents" retry={monitoredProject.retry} error="The project API returned an unreadable document list." />
                  : documents?.length
                    ? <ProjectDocuments documents={documents} />
                    : <EmptyState icon={<FileText size={24} aria-hidden="true" />} title="No documents available">
                        {linkedReference ? "The project API has no documents for this project." : "Documents appear for projects linked to the project catalog."}
                      </EmptyState>}
            </section>
          )}
          {project && section === "packages" && (
            <section className="procurement-section" aria-labelledby="workspace-list-title">
              {(projectInfo || (!procurement && project.packages.length > 0)) && <section className="project-overview" aria-label="Project overview">
              <dl className="workspace-project-facts">
                {projectInfo && <>
                  <div><dt>Commitment</dt><dd>{formatUsd(projectInfo.commitmentUsd)}</dd></div>
                  <div><dt>Approved</dt><dd>{formatDate(projectInfo.approvedOn)}</dd></div>
                  <div><dt>Lending instrument</dt><dd>{projectInfo.lendingInstrument || "Not reported"}</dd></div>
                </>}
                {procurement
                  ? <div><dt>In tendering</dt><dd>{procurement.bidding} {procurement.bidding === 1 ? "package" : "packages"}</dd></div>
                  : project.packages.length > 0 && <div><dt>Earliest tender</dt>
                    <dd>{nextTender ? <time dateTime={nextTender}>{formatDate(nextTender)}</time> : "Unscheduled"}</dd></div>}
                {projectPackageCounts && <div className="project-facts-status"><dt>Package status</dt><dd>
                  <ul className="project-package-status" aria-label="Packages by status">
                    {(["active", "finished", "stale", "replaced"] as const).map((status) => <li key={status} data-status={status}>
                      {projectPackageCounts[status]} {status}
                    </li>)}
                  </ul>
                </dd></div>}
              </dl>
              </section>}
              <div className="workspace-toolbar">
                <div><h2 id="workspace-list-title">Procurement plan</h2>
                  {!linkedReference && <p className="procurement-description">Shape each package. Plan the next step.</p>}</div>
                <Button type="button" onClick={() => setForm("new")} disabled={form !== null}><Plus /> Add package</Button>
              </div>
              {packageEditor}
              {linkedReference && !projectRecord && <MonitoringState resource="project data" retry={monitoredProject.retry} error={projectLoadError} />}
              {allPackages.length > 0 ? (
                <div className="workspace-ledger">
                  <div className="workspace-filters" aria-label="Filter packages" role="group">
                    <button type="button" aria-pressed={!needsDetails && stageFilter === "all"}
                      onClick={() => { setNeedsDetails(false); setStageFilter("all"); }}>All packages <span>{allPackages.length}</span></button>
                    {(!projectRecord || project.packages.length > 0) && <button type="button" aria-pressed={needsDetails}
                      onClick={() => { setStageFilter("all"); setNeedsDetails(true); }}>Needs details <span>{incomplete.length}</span></button>}
                    {!!livePackages.length && <label className="project-sort workspace-stage-filter">Stage
                      <select value={stageFilter} onChange={(event) => { setNeedsDetails(false); setStageFilter(event.target.value); }}>
                        <option value="all">All stages</option>
                        {Object.entries(lifecycle).filter(([key]) => stages.has(key as keyof typeof lifecycle)).map(([key, { label }]) =>
                          <option key={key} value={key}>{label}</option>)}
                        {stages.has(undefined) && <option value="other">Other or unreported</option>}
                      </select>
                    </label>}
                  </div>
                  <div className="package-columns" aria-hidden="true"><span>Package</span><span>Procurement method</span><span>{projectRecord ? "Tender start / age" : "Tender date"}</span><span>{projectRecord ? "Status / phase" : "Details"}</span><span /></div>
                  {packages.length > 0 ? <ul className="workspace-list">
                    {packages.map((item) => {
                      const monitoring = item.monitoring;
                      const groupCode = monitoring?.procGroup;
                      const methodCode = monitoring?.methodCode;
                      const age = monitoring?.ageDays;
                      const missing = missingDetails(item);
                      const CategoryIcon = item.category === "Works" ? HardHat : item.category === "Goods" ? PackageIcon : Users;
                      return <li key={item.id} className="workspace-package">
                        <div className="workspace-package-name">
                          <span className="workspace-package-icon" data-category={item.category}><CategoryIcon size={19} aria-hidden="true" /></span>
                          <div><Link className="workspace-package-link" href={`${projectUrl(project.id)}&package=${encodeURIComponent(item.id)}`}>{item.name}</Link>
                          {monitoring && <small className="package-row-meta">{monitoring.packageId}</small>}
                          <p>{item.category || (monitoring && "Category not reported")}
                            {groupCode && groupCode !== item.category && " · " + groupCode}</p></div>
                        </div>
                        <span className={`package-method${item.method ? "" : " package-value-empty"}`}>
                          {item.method || (monitoring ? "Method not reported" : "Choose a method")}
                          {methodCode && methodCode !== item.method && <small className="package-row-meta">{methodCode}</small>}
                        </span>
                        <span className="workspace-date"><CalendarDays size={14} aria-hidden="true" />
                          <span>
                            {monitoring && <span className="sr-only">Tender start </span>}
                            {item.tenderDate ? <time dateTime={item.tenderDate}>{formatDate(item.tenderDate)}</time> : <span className="package-value-empty">{monitoring ? "Not reported" : "Not scheduled"}</span>}
                            {monitoring && <small className="package-row-meta">{age == null ? "Age not reported" : `${age} ${age === 1 ? "day" : "days"} old`}</small>}
                          </span>
                        </span>
                        {monitoring ? <span className="workspace-package-stage">
                          <strong className="package-source-term package-status-pill" data-status={monitoring.status?.toLowerCase()}>{monitoring.status || "Status not reported"}</strong>
                          <small>{monitoring.phase ? <>Phase · <span className="package-source-term">{monitoring.phase}</span></> : "Phase not reported"}</small>
                        </span> : <span className={missing ? "workspace-missing" : "workspace-ready"}>
                          {missing ? <CircleAlert size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
                          {missing ? `Needs ${missing}` : "Details complete"}</span>}
                        <div className="workspace-package-actions">
                          <Link className="package-open" aria-label={`Open package ${item.name}`} title="Open package"
                            href={`${projectUrl(project.id)}&package=${encodeURIComponent(item.id)}`}><ArrowRight size={16} aria-hidden="true" /></Link>
                          {!monitoring && <Button type="button" variant="outline" className="package-edit-action" title={`Edit ${item.name}`} aria-label={`Edit ${item.name}`}
                            disabled={form !== null} onClick={() => setForm(item)}><Pencil size={15} aria-hidden="true" /></Button>}
                        </div>
                      </li>;
                    })}
                  </ul> : <p className="workspace-filter-empty">{needsDetails
                    ? "Every draft package has a method and a tender date."
                    : "No packages match this stage."}</p>}
                </div>
              ) : !form && (!linkedReference || projectRecord) && <EmptyState title="No packages yet" icon={<ClipboardList size={25} aria-hidden="true" />}>
                {projectRecord ? "The project API returned no packages." : "Add a package to record its procurement method and planned tender date."}
              </EmptyState>}
              {projectRecord && <>
                {projectRecord.isr != null && <details className="monitoring-response">
                  <summary>Implementation status report</summary><SourceValue value={projectRecord.isr} />
                </details>}
                <ApiResponse data={projectRecord} />
              </>}
            </section>
          )}
          <p className="workspace-note">{profileName ? "PRISM saves this workspace in the demo database." : "PRISM saves draft records in this browser."}</p>
        </div>}
      </main>
      {area !== "chats" && companion}
    </div>
  </>);
}

/** The workspace. `home` renders the Portfolio screen, served at /portfolio. */
export function Workspace({ home = false }: { home?: boolean }) {
  const params = useSearchParams();
  const projectId = home ? null : params.get("project");
  const base = home ? "/portfolio" : "/workspace";
  const href = params.size ? `${base}?${params}` : base;
  const nextFocus = useRef<string | null>(null);
  const [collapsedSidebars, setCollapsedSidebars] = useState({ projects: false, chats: false });
  const demo = useDemoProfile();
  const profileName = demo?.session.stores ? demo.session.profile?.name : undefined;
  const raw = useSyncExternalStore(subscribe, readStorage, () => undefined);
  const preferences = usePixiePreferences();
  const speech = usePixieSpeech();
  const requestedChat = !projectId && params.get("view") === "chats" ? params.get("chat") : null;
  const chatId = requestedChat || preferences.chatId;
  const profileReady = !!demo;
  const profileId = demo?.session.stores ? demo.session.profile?.id : undefined;

  useEffect(() => {
    if (profileReady && requestedChat) updatePixiePreferences({ chatId: requestedChat });
  }, [profileReady, profileId, requestedChat]);

  useEffect(() => {
    if (nextFocus.current !== href) return;
    nextFocus.current = null;
    focusWorkspace();
  }, [href]);

  function navigate(destination: string) {
    if (destination === href) {
      focusWorkspace();
      return;
    }
    nextFocus.current = destination;
    window.history.pushState(null, "", destination);
  }

  if (!profileReady || raw === undefined) return <WorkspaceLoading />;

  let projects: Project[];
  try {
    projects = readProjects(raw);
  } catch {
    return <main id="workspace-main" className="workspace-width workspace-loading">
      <h1>Workspace unavailable</h1>
      <p>Check your browser storage settings and reload this page.</p>
      {preferences.miniHidden
        ? <Button type="button" onClick={() => updatePixiePreferences({ miniHidden: false })}>Show Pixie</Button>
        : <WorkspaceCompanion preferences={preferences} speech={speech} />}
    </main>;
  }

  return <WorkspaceScreen key={`${profileId ?? "guest"}/${home ? "home" : projectId ?? "projects"}`} home={home} projects={projects} profileName={profileName} projectId={projectId} navigate={navigate} chatId={chatId} preferences={preferences} speech={speech}
    collapsedSidebars={collapsedSidebars} toggleSidebar={(area) => {
      setCollapsedSidebars((current) => ({ ...current, [area]: !current[area] }));
    }} />;
}
