"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Archive, ArrowRight, CalendarDays, Check, CircleAlert, ChevronRight, ClipboardList, FileText, Folder, FolderOpen, HardHat, Layers3, Package as PackageIcon, PanelLeft, Pencil, Plus, Search, Star, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { PrismMark } from "@/components/prism-mark";
import { Button } from "@/components/ui/button";
import { ProjectCatalog } from "./project-catalog";
import { ApiResponse, MonitoringState, SourceValue } from "./monitoring-detail";
import {
  countryName, formatDate, isCatalogProject, isProjectDocument, isProjectRecord, lifecycle, monitoringPackageDetails, packageStage,
  type CatalogProject, type PackageRecord, type PackageSummary, type ProjectCatalogData, type ProjectRecord,
} from "./monitoring-data";
import { useMonitoring } from "./use-monitoring";
import { ProjectCard } from "./project-card";
import { ProjectDocuments } from "./project-documents";
import { WorkspaceLoading } from "./workspace-loading";
import { WorkspaceCompanion } from "./workspace-companion";
import { saveChatTurn, useWorkspaceChats } from "./workspace-chats";
import { ChatHistory, chatUrl, WorkspaceRail, type WorkspaceArea } from "./workspace-navigation";
import { WorkspaceSearch } from "./workspace-search";
import { PackageDetail } from "./package-detail";
import type { TenderTurn } from "./tender-conversation";

type Package = { id: string; name: string; category: string; method: string; tenderDate: string; conversation?: TenderTurn[] };
type PackageListItem = Package & { monitoring?: PackageSummary };
export type Project = { id: string; name: string; reference: string; country?: string; archived?: boolean; pinned?: boolean; sample?: boolean; monitoring?: true; catalog?: CatalogProject; packages: Package[] };

// shortcut: This preview stores drafts in one browser. Use account-scoped storage before accepting Bank data.
const storageKey = "prism-workspace-v1";

const samplePackages: Package[] = [
  { id: "roads", name: "Road rehabilitation works", category: "Works", method: "Request for bids", tenderDate: "2027-02-18" },
  { id: "supervision", name: "Construction supervision", category: "Consulting services", method: "Quality and cost-based selection", tenderDate: "" },
  { id: "equipment", name: "Road safety equipment", category: "Goods", method: "", tenderDate: "2027-03-09" },
];

function projectUrl(id: string) {
  return `/workspace?project=${encodeURIComponent(id)}`;
}

function missingDetails(item: Package) {
  return [!item.method && "method", !item.tenderDate && "tender date"].filter(Boolean).join(" and ");
}

function readStorage() {
  try {
    return window.localStorage.getItem(storageKey) ?? "[]";
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(storageKey, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(storageKey, listener);
  };
}

function readProjects(raw: string | null): Project[] {
  if (raw === null) throw new Error("Workspace storage is unavailable.");
  return JSON.parse(raw);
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

function ProjectNavigation({ projects, project, section, view }: {
  projects: Project[];
  project?: Project;
  section: "packages" | "package" | "documents";
  view: string;
}) {
  const active = projects.filter((item) => !item.archived);
  const recent = active.filter((item) => item.id !== project?.id).slice(0, 5);

  return (
    <nav className="workspace-nav" aria-label="Workspace">
      <Link className="workspace-brand" href="/workspace" aria-label="PRISM workspace">
        <span className="workspace-brand-mark"><PrismMark /></span><span>PRISM</span>
      </Link>
      <div className="workspace-primary-nav">
        <Link className="workspace-home" href="/workspace" aria-current={!project && view === "all" ? "page" : undefined}>
          <Layers3 size={18} aria-hidden="true" /> Projects <span>{active.length}</span>
        </Link>
      </div>
      <div className="workspace-nav-projects">
        {project && <section className="workspace-nav-group workspace-active-project">
          <h2>Active project</h2>
          <p className="workspace-active-project-name"><FolderOpen size={16} aria-hidden="true" />{project.name}</p>
          <ul>
            <li><Link href={projectUrl(project.id)} aria-current={section === "package" ? "location" : section === "packages" ? "page" : undefined}>
              <ClipboardList size={16} aria-hidden="true" /> Packages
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
      </div>
      <div className="workspace-nav-footer">
        <Link href="/workspace?view=archived" aria-current={!project && view === "archived" ? "page" : undefined}><Archive size={17} aria-hidden="true" /> Archived</Link>
        <Link href="/">About PRISM <ArrowRight size={15} aria-hidden="true" /></Link>
        <div className="workspace-preview-account"><span><PrismMark /></span><div><strong>Preview workspace</strong><small>Saved on this device</small></div></div>
      </div>
    </nav>
  );
}

function WorkspaceScreen({ projects, projectId }: { projects: Project[]; projectId: string | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [form, setForm] = useState<"new" | Package | null>(null);
  const [error, setError] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [notice, setNotice] = useState("");
  const [needsDetails, setNeedsDetails] = useState(false);
  const [stageFilter, setStageFilter] = useState("all");
  const project = projects.find(({ id }) => id === projectId);
  const packageId = searchParams.get("package");
  const section = packageId ? "package" : searchParams.get("tab") === "documents" ? "documents" : "packages";
  const savedProjectInfo = project?.catalog?.projectId === project?.reference ? project?.catalog : undefined;
  const linkedReference = project?.monitoring ? project.reference : null;
  const monitoredProject = useMonitoring<ProjectRecord>(linkedReference ? "/projects/" + encodeURIComponent(linkedReference) + "?include=packages" : null);
  const projectRecord = linkedReference && isProjectRecord(monitoredProject.data, linkedReference) ? monitoredProject.data : undefined;
  const procurement = projectRecord?.procurement;
  const documentList = projectRecord?.documents;
  const documents = Array.isArray(documentList) && documentList.every(isProjectDocument) ? documentList : undefined;
  const projectLoadError = monitoredProject.error ?? (monitoredProject.data && !projectRecord ? "The project API returned an unreadable project." : undefined);
  const projectClosingDate = projectRecord?.closingDate ?? savedProjectInfo?.closingDate;
  const monitoredPackageId = linkedReference && packageId?.startsWith(linkedReference + "/") ? packageId : null;
  const monitoredPackage = useMonitoring<PackageRecord>(monitoredPackageId ? "/package-detail?" + new URLSearchParams({ id: monitoredPackageId }) : null);
  const packageRecord = monitoredPackage.data?.packageId === monitoredPackageId && monitoredPackage.data?.projectId === linkedReference &&
    Array.isArray(monitoredPackage.data.notices) && Array.isArray(monitoredPackage.data.warnings) ? monitoredPackage.data : undefined;
  const activePackage = project?.packages.find(({ id }) => id === packageId);
  const view = searchParams.get("view") === "local" ? "all" : searchParams.get("view") ?? "all";
  const area: WorkspaceArea = !projectId && !searchParams.has("edit") && (view === "home" || view === "chats") ? view : "projects";
  const savedChats = useWorkspaceChats();
  const [newChatId] = useState(() => crypto.randomUUID());
  const requestedChatId = searchParams.get("chat");
  const chatId = requestedChatId || newChatId;
  const packageChats = area === "chats" ? projects.flatMap((entry) => entry.packages.flatMap((draft) =>
    draft.conversation?.length ? [{ id: `draft:${entry.id}/${draft.id}`, title: draft.name, project: entry, draft }] : []
  )) : [];
  const selectedDraftChat = packageChats.find((chat) => chat.id === chatId);
  const pixieChatId = monitoredPackageId ? "package:" + monitoredPackageId : project ? "project:" + project.id : "workspace";
  const savedChat = savedChats.find((chat) => chat.id === (area === "chats" ? chatId : pixieChatId));
  const chatProject = area === "chats" ? selectedDraftChat?.project : project;
  const chatProjectId = chatProject?.reference && /^P\d{6}$/.test(chatProject.reference) ? chatProject.reference : savedChat?.projectId;
  const chatPackageId = area === "chats" ? savedChat?.packageId : monitoredPackageId ?? undefined;
  const chatDraft = area === "chats" ? selectedDraftChat?.draft : activePackage;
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
    (view !== "pinned" || item.pinned) &&
    `${item.name} ${item.reference} ${item.country ?? ""}`.toLowerCase().includes(projectSearch.trim().toLowerCase()));
  const showCatalog = projectMode === "catalog" || (
    area === "projects" && !projectId && !editProject && visibleProjects.some((item) => item.monitoring)
  );
  const catalog = useMonitoring<ProjectCatalogData>(showCatalog ? "/projects" : null);
  const projectList = catalog.data?.projects;
  const catalogProjects = Array.isArray(projectList) && projectList.every(isCatalogProject) ? projectList : undefined;
  const catalogById = new Map(catalogProjects?.map((record) => [record.projectId, record]));

  if (sort === "name") visibleProjects.sort((a, b) => a.name.localeCompare(b.name));
  const latest = activeProjects[0];
  const nextTender = project?.packages.map((item) => item.tenderDate).filter(Boolean).sort()[0];

  function save(update: (current: Project[]) => Project[]) {
    const updated = update(readProjects(readStorage()));
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      throw new Error("Could not save to this browser. Check your browser storage and try again.");
    }
    window.dispatchEvent(new Event(storageKey));
  }

  function openProjectCatalog(trigger: HTMLButtonElement) {
    addTrigger.current = trigger;
    setProjectMode("catalog");
  }

  function finishAddingProject(name: string) {
    setProjectMode(null);
    setNotice(`${name} added to the workspace.`);
    setProjectSearch("");
    if (view !== "all") router.replace("/workspace");
  }

  function linkProject(record: CatalogProject) {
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
    finishAddingProject(name);
  }

  function openSample() {
    const existing = readProjects(readStorage()).find((item) => item.sample && !item.archived);
    if (existing) {
      router.push(projectUrl(existing.id));
      return;
    }
    const id = crypto.randomUUID();
    save((current) => [{ id, name: "Rural roads improvement", reference: "", country: "", sample: true, packages: samplePackages }, ...current]);
    router.push(projectUrl(id));
  }

  function togglePin() {
    if (!project) return;
    save((current) => current.map((item) => item.id === project.id ? { ...item, pinned: !item.pinned } : item));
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

  function saveWorkspaceTurn(turn: TenderTurn) {
    if (!chatDraft) {
      const id = area === "chats" ? chatId : pixieChatId;
      saveChatTurn({ id, projectId: chatProjectId, packageId: chatPackageId }, turn);
      if (area === "chats" && !requestedChatId) window.history.replaceState(null, "", chatUrl(id));
      return;
    }
    save((current) => {
      const entry = current.find(({ id }) => id === chatProject?.id);
      const item = entry?.packages.find(({ id }) => id === chatDraft.id);
      if (!entry || !item) throw new Error("This package is no longer available.");
      const updated = { ...item, conversation: [...(item.conversation ?? []), turn] };
      const packages = entry.packages.map((record) => record.id === item.id ? updated : record);
      return [{ ...entry, packages }, ...current.filter(({ id }) => id !== entry.id)];
    });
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

  const navigation = area === "chats"
    ? <ChatHistory chats={savedChats} packageChats={packageChats} activeId={chatId} onNew={() => {
        setMobileNav(false);
        router.push(chatUrl(crypto.randomUUID()), { scroll: false });
      }} />
    : area === "projects" ? <ProjectNavigation projects={projects} project={project} section={section} view={view} /> : null;
  const companion = <WorkspaceCompanion key={area === "chats" ? chatId : packageId ?? pixieChatId}
    inline={area === "chats"} draft={chatDraft} history={savedChat?.turns} saveTurn={saveWorkspaceTurn}
    projectId={chatProjectId} packageId={chatPackageId} />;

  const projectDetailsForm = (
    <WorkspaceForm key={editProject?.id ?? "new-project"} title="Project details"
              action={editProject ? "Save changes" : "Add project"} onSave={addProject} onCancel={() => editProject ? router.replace("/workspace") : setProjectMode("catalog")}>
              <label>Project name<input name="name" defaultValue={editProject?.name} maxLength={150} required autoFocus /></label>
              <label>Project ID {!editProject?.monitoring && <span>(optional)</span>}<input name="reference" defaultValue={editProject?.reference} placeholder="P123456" maxLength={30} readOnly={!!editProject?.monitoring} /></label>
              <label>Country <span>(optional)</span><input name="country" defaultValue={editProject?.country} maxLength={80} /></label>
            </WorkspaceForm>
  );

  return (
    <div className="workspace-shell" data-area={area}>
      <WorkspaceRail area={area} />
      {navigation && <aside className="workspace-sidebar">{navigation}</aside>}
      <main id="workspace-main" className="workspace-main">
        <header className="workspace-topbar">
          <div className="workspace-width workspace-topbar-inner">
          {navigation && <Dialog.Root open={mobileNav} onOpenChange={setMobileNav}>
            <Dialog.Trigger className="workspace-mobile-toggle" aria-label={area === "chats" ? "Open chat history" : "Open project navigation"}><PanelLeft size={20} /></Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="ui-dialog-overlay" />
              <Dialog.Content className="workspace-drawer" onClick={(event) => {
                if (event.target instanceof Element && event.target.closest("a")) setMobileNav(false);
              }}>
                <Dialog.Title className="sr-only">{area === "chats" ? "Chat history" : "Project navigation"}</Dialog.Title>
                <Dialog.Description className="sr-only">{area === "chats" ? "Start a chat or open a saved conversation." : "Find, open, or add a project."}</Dialog.Description>
                <Dialog.Close className="workspace-drawer-close" aria-label="Close navigation"><X size={20} /></Dialog.Close>
                {navigation}
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>}
          {area === "projects" && <>
            <Link href="/workspace"><Layers3 size={16} aria-hidden="true" /> Workspace</Link>
            {project && <>
              <ChevronRight size={14} aria-hidden="true" />
              {packageId ? <Link className="workspace-project-crumb" href={projectUrl(project.id)}>{project.name}</Link> : <span>{project.name}</span>}
            </>}
            {project && packageId && <><ChevronRight size={14} aria-hidden="true" /><span>Package</span></>}
            <WorkspaceSearch projects={searchProjects} />
          </>}
          {area === "chats" && <h1 className="workspace-chat-title">{selectedDraftChat?.title ?? savedChat?.title ?? "Chats"}</h1>}
          {area === "home" && <span>PRISM</span>}
          </div>
        </header>
        {area === "home" && <div className="workspace-width workspace-content workspace-home-content">
          <h1>Home</h1>
          <p>Work in progress.</p>
        </div>}
        {area === "chats" && <div className="workspace-width workspace-chat-content">{companion}</div>}
        {area === "projects" && <div className="workspace-width workspace-content">
          {!activePackage && !monitoredPackageId && <div className="workspace-intro">
            <div className="workspace-heading">
              {project && <span className="workspace-project-mark">{packageId
                ? <ClipboardList size={25} aria-hidden="true" /> : <FolderOpen size={25} aria-hidden="true" />}</span>}
              <div>
              <h1>{packageId && project ? "Package unavailable"
                : project?.name ?? (projectId ? "Project unavailable" : editProject ? "Edit project" : view === "pinned" ? "Pinned projects" : view === "archived" ? "Archived projects" : "Projects")}</h1>
              <p>{packageId && project ? "This package is unavailable in this project."
                : project?.sample ? "Sample project · Illustrative procurement data"
                : project ? ([project.country, project.reference, projectRecord?.status ?? savedProjectInfo?.status,
                  projectClosingDate && "Closes " + formatDate(projectClosingDate)].filter(Boolean).join(" · ") || "Project procurement plan")
                : projectId ? "This project is unavailable in this browser."
                : "Your projects, procurement plans, and conversations."}</p>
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
                    loadError={catalog.error ?? (catalog.data && !catalogProjects ? "The project API returned an unreadable list." : undefined)}
                    references={projects.filter((item) => item.monitoring).map((item) => item.reference)}
                    onAdd={linkProject} onCreateDraft={() => setProjectMode("draft")} />
                : projectDetailsForm}
            </Dialog.Content>
          </Dialog.Root>
          {notice && <p className="workspace-notice" role="status">{notice}</p>}
          {!projectId && !editProject && (
            <>
              {(activeProjects.length > 0 || view === "archived") && <div className="project-gallery-controls">
                <label className="project-gallery-search"><Search size={16} aria-hidden="true" />
                  <input type="search" value={projectSearch} onChange={(event) => setProjectSearch(event.target.value)}
                    aria-label="Filter projects" placeholder="Filter projects…" />
                </label>
                <span className="project-result-count">{visibleProjects.length} {visibleProjects.length === 1 ? "project" : "projects"}</span>
                <label className="project-sort"><span>Sort by</span><select aria-label="Sort projects" value={sort} onChange={(event) => setSort(event.target.value)}>
                  <option value="recent">Recently updated</option><option value="name">Name</option>
                </select></label>
              </div>}
              {activeProjects.length > 0 || view === "archived" || projectSearch ? (
                <section aria-label="Projects">
                  {visibleProjects.length > 0 ? <ul className="project-gallery">
                    {visibleProjects.map((item) => <li key={item.id}>
                      <ProjectCard project={item} catalogProject={item.monitoring ? catalogById.get(item.reference) : undefined}
                        onPin={() => updateProject(item, "pin")}
                        onArchive={() => updateProject(item, "archive")}
                        onRename={() => router.push(`/workspace?edit=${encodeURIComponent(item.id)}`)} />
                    </li>)}
                  </ul> : <div className="project-gallery-empty">
                    <FolderOpen size={26} aria-hidden="true" />
                    <h2>{view === "archived" ? "No archived projects" : "No matching projects"}</h2>
                    <p>{view === "archived" ? "Archived projects stay here until you restore them." : "Try another name or project ID."}</p>
                    {projectSearch && <Button variant="outline" type="button" onClick={() => setProjectSearch("")}>Clear search</Button>}
                  </div>}
                </section>
              ) : (
                <div className="project-gallery-onboarding">
                  <div className="project-gallery-welcome">
                    <span className="project-welcome-mark" aria-hidden="true"><PrismMark /></span>
                    <h2>A place for every project.</h2>
                    <p>Keep your procurement packages, plans, and conversations together.</p>
                    <Button type="button" onClick={(event) => openProjectCatalog(event.currentTarget)}><Plus /> Add your first project</Button>
                  </div>
                  <div className="project-gallery-sample">
                    <div className="project-sample-preview" aria-hidden="true"><FolderOpen size={22} /><strong>Rural roads improvement</strong>
                      <span>Road rehabilitation works</span><span>Construction supervision</span><span>Road safety equipment</span>
                    </div>
                    <div><h2>See a project in action</h2><p>Explore three packages and try a planning conversation.</p>
                      <Button variant="outline" type="button" onClick={() => {
                        try { openSample(); setError(""); } catch { setError("Could not open the sample. Check your browser storage."); }
                      }}>Try a sample plan <ArrowRight /></Button>
                    </div>
                  </div>
                </div>
              )}
              {latest && !projects.some((item) => item.sample) && <button className="project-sample-link" type="button" onClick={() => {
                try { openSample(); setError(""); } catch { setError("Could not open the sample. Check your browser storage."); }
              }}>Explore a sample project <ArrowRight size={15} /></button>}
            </>
          )}
          {activePackage && <PackageDetail key={activePackage.id} details={activePackage}
            isSample={!!project?.sample} />}
          {monitoredPackageId && (packageRecord
            ? <PackageDetail key={packageRecord.packageId} details={monitoringPackageDetails(packageRecord)}
                isSample={false} monitoring={packageRecord} />
            : <MonitoringState resource="package" retry={monitoredPackage.retry}
                error={monitoredPackage.error ?? (monitoredPackage.data ? "The monitoring API returned an unreadable package." : undefined)} />
          )}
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
              {(projectRecord || project.packages.length > 0) && <dl className="workspace-summary">
                <div><dt><Layers3 size={16} aria-hidden="true" /> Packages</dt><dd>{allPackages.length}</dd></div>
                {procurement ? <>
                  <div><dt><ClipboardList size={16} aria-hidden="true" /> Active packages</dt><dd>{procurement.packages.active}</dd></div>
                  <div><dt><CalendarDays size={16} aria-hidden="true" /> In tendering</dt><dd>{procurement.bidding}</dd></div>
                </> : <>
                  <div><dt><CircleAlert size={16} aria-hidden="true" /> Need details</dt><dd>{incomplete.length}</dd></div>
                  <div><dt><CalendarDays size={16} aria-hidden="true" /> Earliest tender</dt>
                    <dd>{nextTender ? <time dateTime={nextTender}>{formatDate(nextTender)}</time> : "Unscheduled"}</dd></div>
                </>}
              </dl>}
              <div className="workspace-toolbar">
                <div><h2 id="workspace-list-title">Procurement plan</h2><p className="procurement-description">{linkedReference
                  ? "Review procurement stages and package records."
                  : "Shape each package. Plan the next step."}</p></div>
                <Button type="button" onClick={() => setForm("new")} disabled={form !== null}><Plus /> Add package</Button>
              </div>
              {form && (
                <WorkspaceForm key={editing?.id ?? "new-package"} title={editing ? "Edit package" : "New package"}
                  action={editing ? "Save changes" : "Add package"} onSave={savePackage} onCancel={() => setForm(null)}>
                  <label>Package name<input name="name" defaultValue={editing?.name} maxLength={150} required autoFocus /></label>
                  <label>Category<select name="category" defaultValue={editing?.category} required>
                    <option>Goods</option><option>Works</option><option>Consulting services</option><option>Non-consulting services</option>
                  </select></label>
                  <label>Procurement method <span>(optional)</span><input name="method" defaultValue={editing?.method} maxLength={80} /></label>
                  <label>Planned tender date <span>(optional)</span><input type="date" name="tenderDate" defaultValue={editing?.tenderDate} /></label>
                </WorkspaceForm>
              )}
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
                          <strong className="package-source-term">{monitoring.status || "Status not reported"}</strong>
                          <small>{monitoring.phase ? <>Phase · <span className="package-source-term">{monitoring.phase}</span></> : "Phase not reported"}</small>
                        </span> : <span className={missing ? "workspace-missing" : "workspace-ready"}>
                          {missing ? <CircleAlert size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
                          {missing ? `Needs ${missing}` : "Details complete"}</span>}
                        <div className="workspace-package-actions">
                          <Button asChild variant="outline" className="package-plan-action"><Link aria-label={`Open package ${item.name}`}
                            href={`${projectUrl(project.id)}&package=${encodeURIComponent(item.id)}`}>Open package <ArrowRight size={15} aria-hidden="true" /></Link></Button>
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
                <p className="workspace-note">
                  {projectRecord.procurement.packages.finished} finished · {projectRecord.procurement.packages.replaced} replaced · {projectRecord.procurement.packages.stale} stale
                </p>
                {projectRecord.isr != null && <details className="monitoring-response">
                  <summary>Implementation status report</summary><SourceValue value={projectRecord.isr} />
                </details>}
                <ApiResponse data={projectRecord} />
              </>}
            </section>
          )}
          <p className="workspace-note">PRISM saves draft records in this browser.</p>
        </div>}
      </main>
      {area !== "chats" && companion}
    </div>
  );
}

export function Workspace() {
  const projectId = useSearchParams().get("project");
  const raw = useSyncExternalStore(subscribe, readStorage, () => undefined);
  if (raw === undefined) return <WorkspaceLoading />;

  let projects: Project[];
  try {
    projects = readProjects(raw);
    if (!Array.isArray(projects)) throw new Error("Invalid workspace data.");
  } catch {
    return <main id="workspace-main" className="workspace-width workspace-loading">
      <h1>Workspace unavailable</h1>
      <p>Check your browser storage settings and reload this page.</p>
      <WorkspaceCompanion />
    </main>;
  }

  return <WorkspaceScreen key={projectId ?? "projects"} projects={projects} projectId={projectId} />;
}
