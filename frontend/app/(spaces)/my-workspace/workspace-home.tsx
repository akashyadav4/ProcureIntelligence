"use client";

import { Bell, Building2, CalendarClock, Check, ChevronLeft, ChevronRight, FileSignature, FolderKanban, History, LayoutGrid, ListTodo, MessagesSquare, Package, Plus, ShieldAlert, StickyNote, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useDemoProfile } from "@/app/workspace/demo-account/demo-storage";
import { useContinueWorking, useProjects } from "@/app/workspace/home/use-continue-working";
import { useTrackedPackages } from "@/app/workspace/packages/use-tracked-packages";
import { codeLabel, riskLabels } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { ProjectCard } from "@/app/workspace/projects/project-card";
import { summarizeProjectWork } from "@/app/workspace/projects/project-card-data";
import { save } from "@/app/workspace/workspace-projects";
import { messageOf, useApi } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { AddItem } from "../documents/add-item";
import { anything, at, catalogSchema, catalogUrl, ratingTone, send, taskSchema, tasksSchema, useContract, watchListSchema, whyMissing, type Workspace } from "../shared/contract";
import { Split, statusParts } from "../shared/charts";
import { DateText, PageHead, Pending } from "../shared/ui";
import { countLevels, highestRated, levels, riskItems } from "../shared/risk-causes";
import { RatingDial } from "../shared/risk-visuals";
import { useMyRisks } from "../shared/use-my-risks";
import shared from "../shared/dashboard.module.css";
import own from "./overview.module.css";
import { AddWatch } from "./add-watch";
import "@/app/workspace/workspace.css";

/** Two cards a row: the projects and their risks, then what was opened last and what is left to do.
    WatchList and RecentNotes are hidden for now, to keep the page calm. Notes are also under Documents. */
export function WorkspaceHome() {
  const [version, setVersion] = useState(0);
  return <>
    <PageHead title="Overview" intro="Your projects, their risks, and your own work." />
    <div className={own.page}>
      <div className={own.cards}>
        <MyProjects />
        <MyRisk />
        <RecentlyOpened />
        <MyTasks version={version} onChanged={() => setVersion((value) => value + 1)} />
      </div>
    </div>
  </>;
}

type Home = { data?: Workspace; error?: Error; retry: () => void };

function Tile({ id, title, Icon, count, actions, children }: { id: string; title: string; Icon: LucideIcon; count?: number; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className={cn(shared.card, own.tile)} aria-labelledby={id}>
      <header className={own.tileHead}>
        <span className={shared.icon}><Icon size={18} aria-hidden="true" /></span>
        <h2 id={id}>{title}</h2>
        {count ? <span className={shared.count}>{count}</span> : null}
        <div className={own.tileActions}>{actions}</div>
      </header>
      {children}
    </section>
  );
}

const IconLink = ({ href, label, Icon }: { href: string; label: string; Icon: LucideIcon }) => <Link href={href} className={own.iconButton} aria-label={label} title={label}><Icon size={18} aria-hidden="true" /></Link>;
const addButton = (label: string) => <button type="button" className={own.iconButton} aria-label={label} title={label}><Plus size={18} aria-hidden="true" /></button>;
const Empty = ({ children }: { children: ReactNode }) => <div className={own.empty}>{children}</div>;

/** The packages and chats opened last. */
function RecentlyOpened() {
  const recent = useContinueWorking(3);
  const ready = !!useDemoProfile();
  return (
    <Tile id="recently-opened" title="Recently opened" Icon={History}>
      {recent.length ? <ul className={own.rows}>{recent.map(({ title, detail, href }) => <li key={href}>
        <span className={own.rowIcon}>{detail === "Chat" ? <MessagesSquare size={16} aria-hidden="true" /> : <Package size={16} aria-hidden="true" />}</span>
        <div className={`${own.rowText} ${own.oneLine}`}><Link href={href} title={title}>{title}</Link><p>{detail}</p></div>
      </li>)}</ul> : <Empty><p>{ready ? "The packages and chats you open appear here." : "Loading your work…"}</p></Empty>}
    </Tile>
  );
}

/** One project at a time, as its card on the projects page. */
function MyProjects() {
  const router = useRouter();
  const ready = !!useDemoProfile();
  const saved = useProjects().filter(({ archived }) => !archived);
  const projects = [...saved].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const [at, setAt] = useState(0);
  const [problem, setProblem] = useState("");
  const index = Math.min(at, Math.max(0, projects.length - 1));
  const project = projects.at(index);
  const catalog = useApi(catalogUrl, catalogSchema);
  const known = catalog.data?.projects.find(({ projectId }) => projectId === project?.reference);
  const today = new Date().toLocaleDateString("en-CA");
  const tracked = useTrackedPackages(project ? [project] : [], today);
  const change = (update: { pinned?: boolean; archived?: boolean }) => {
    try {
      save((all) => all.map((item) => (item.id === project?.id ? { ...item, ...update } : item)));
      setProblem("");
    } catch (error) {
      setProblem(messageOf(error));
    }
  };
  return (
    <Tile id="my-projects" title="My projects" Icon={FolderKanban} count={projects.length} actions={<><IconLink href="/browse" label="Find a project to add" Icon={Plus} /><IconLink href="/workspace?view=all" label="All projects" Icon={LayoutGrid} /></>}>
      {tracked.loaders}
      {problem ? <p role="alert" className={own.problem}>{problem}</p> : null}
      {project ? <div className={own.spotlight}>
        <ProjectCard key={project.id} project={project} catalogProject={known} today={today} work={summarizeProjectWork(tracked.followed, today)}
          onPin={() => { change({ pinned: !project.pinned }); setAt(0); }} onArchive={() => change({ archived: true })} onRename={() => router.push(`/workspace?edit=${encodeURIComponent(project.id)}`)} />
        {known ? <Split label="Packages by status" parts={statusParts(known.packages)} /> : null}
        {projects.length > 1 ? <div className={own.pager}>
          <button type="button" className={own.iconButton} aria-label="Previous project" disabled={!index} onClick={() => setAt(index - 1)}><ChevronLeft size={18} aria-hidden="true" /></button>
          <span role="status">{index + 1} of {projects.length}</span>
          <button type="button" className={own.iconButton} aria-label="Next project" disabled={index === projects.length - 1} onClick={() => setAt(index + 1)}><ChevronRight size={18} aria-hidden="true" /></button>
        </div> : null}
      </div> : <Empty><p>{ready ? "No projects yet." : "Loading projects…"}</p>{ready ? <Button asChild variant="outline"><Link href="/browse">Find a project</Link></Button> : null}</Empty>}
    </Tile>
  );
}

/** How many risks of each level the projects have. Each level opens the risk page at what causes them. */
function MyRisk() {
  const { projects, homes, error, retry } = useMyRisks();
  const counts = countLevels(riskItems(projects ?? []));
  return (
    <Tile id="my-risk" title="My risk" Icon={ShieldAlert} actions={<IconLink href="/my-workspace/risk" label="All risks" Icon={LayoutGrid} />}>
      {!projects ? <Pending what="risks" error={error} retry={retry} /> : projects.length ? <>
        <RatingDial rating={highestRated(projects)?.rating ?? null} />
        <ul className={own.levels}>{levels.map((level) => <li key={level}><Link href={`/my-workspace/risk?level=${level}`} data-level={level} data-some={counts[level] > 0}><span>{riskLabels[level]}</span><strong>{counts[level]}</strong></Link></li>)}</ul>
        {/* One project has its rating on the dial already. */}
        {projects.length > 1 ? <ul className={own.rows}>
          {projects.slice(0, 3).map(({ project_id, name, loaded, rating }) => <li key={project_id}>
            <div className={own.rowText}><Link href={homes.get(project_id) ?? "/my-workspace/risk"}>{name}</Link><p>{!loaded ? "Could not be loaded" : rating ? <>World Bank rating, <DateText value={rating.reported_on} /></> : "No World Bank rating"}</p></div>
            {rating ? <StatusBadge tone={ratingTone(rating.value)}>{rating.value}</StatusBadge> : null}
          </li>)}
        </ul> : null}
      </> : <Empty><p>The risks of your projects appear here.</p></Empty>}
    </Tile>
  );
}

function MyTasks({ version, onChanged }: { version: number; onChanged: () => void }) {
  const { data, error, retry, replace } = useContract("workspace/tasks", tasksSchema, version);
  const [problem, setProblem] = useState("");
  const open = data?.items.filter(({ status }) => status === "open") ?? [];
  // The tasks with a date come first, soonest first.
  const first = [...open].sort((a, b) => (a.due_date ?? "9").localeCompare(b.due_date ?? "9")).slice(0, 3);
  async function finish(id: string) {
    try {
      const { data: saved } = await send("PATCH", `workspace/tasks/${at(id)}`, taskSchema, { status: "done" });
      if (data) replace({ items: data.items.map((item) => (item.id === saved.id ? saved : item)) });
      setProblem("");
    } catch (cause) {
      setProblem(messageOf(cause));
    }
  }
  return (
    <Tile id="my-tasks" title="My tasks" Icon={ListTodo} count={open.length} actions={<IconLink href="/documents?tab=tasks" label="All tasks" Icon={LayoutGrid} />}>
      {problem ? <p role="alert" className={own.problem}>{problem}</p> : null}
      {!data ? <Pending what="tasks" error={error} retry={retry} /> : first.length ? <ul className={own.rows}>{first.map(({ id, title, due_date }) => <li key={id}>
        <span className={own.rowIcon}><CalendarClock size={16} aria-hidden="true" /></span>
        <div className={own.rowText}><strong>{title}</strong><p>{due_date ? <>Due <DateText value={due_date} /></> : "No due date"}</p></div>
        <button type="button" className={own.iconButton} aria-label={`Mark as done: ${title}`} title="Mark as done" onClick={() => finish(id)}><Check size={18} aria-hidden="true" /></button>
      </li>)}</ul> : <Empty><p>You have no open tasks.</p></Empty>}
      <div className={own.foot}><AddItem kind="task" trigger={<Button type="button" variant="outline" className="w-full"><Plus aria-hidden="true" />Add a task</Button>} onAdded={onChanged} /></div>
    </Tile>
  );
}

const watched = { project: FolderKanban, contract: FileSignature, supplier: Building2 };
export function WatchList() {
  const [version, setVersion] = useState(0);
  const { data, error, retry, replace } = useContract("workspace/watch-list", watchListSchema, version);
  const [problem, setProblem] = useState("");
  const items = data?.items ?? [];
  async function stop(id: string) {
    try {
      await send("DELETE", `workspace/watch-list/${at(id)}`, anything);
      if (data) replace({ ...data, items: data.items.filter((item) => item.id !== id) });
      setProblem("");
    } catch (cause) {
      setProblem(messageOf(cause));
    }
  }
  return (
    <Tile id="watch-list" title="Watch list" Icon={Bell} count={items.length} actions={<AddWatch trigger={addButton("Watch a project, contract or supplier")} onAdded={() => setVersion((value) => value + 1)} />}>
      {problem ? <p role="alert" className={own.problem}>{problem}</p> : null}
      {!data ? <Pending what="your watch list" error={error} retry={retry} /> : items.length ? <ul className={own.rows}>{items.slice(0, 4).map(({ id, target_type, title, last_change, last_changed_at }) => {
        const Icon = watched[target_type];
        return <li key={id}>
          <span className={own.rowIcon}><Icon size={16} aria-hidden="true" /></span>
          <div className={own.rowText}><strong>{title}</strong><p>{last_change ? codeLabel(last_change) : "No changes yet"}{last_changed_at ? <>, <DateText value={last_changed_at} /></> : null}</p></div>
          <button type="button" className={own.iconButton} aria-label={`Stop watching ${title}`} title="Stop watching" onClick={() => stop(id)}><X size={18} aria-hidden="true" /></button>
        </li>;
      })}</ul> : <Empty><p>Watch a project, contract or supplier to see what changes.</p></Empty>}
      {items.length && whyMissing(data, "last_change") ? <p className="mt-auto pt-3 text-sm text-muted-foreground">{whyMissing(data, "last_change")}</p> : null}
    </Tile>
  );
}

export function RecentNotes({ home, onAdded }: { home: Home; onAdded: () => void }) {
  const notes = home.data?.recent_notes ?? [];
  return (
    <Tile id="recent-notes" title="Recent notes" Icon={StickyNote} count={home.data?.counts.notes} actions={<><AddItem kind="note" trigger={addButton("Add a note")} onAdded={onAdded} /><IconLink href="/documents?tab=notes" label="All notes" Icon={LayoutGrid} /></>}>
      {!home.data ? <Pending what="notes" error={home.error} retry={home.retry} /> : notes.length ? <ul className={own.notes}>{notes.slice(0, 3).map(({ id, title, body, updated_at }) => <li key={id}>
        <Link href={`/documents/${at(id)}`}><strong>{title}</strong>{body.trim() !== title ? <p>{body}</p> : null}<small><DateText value={updated_at} /></small></Link>
      </li>)}</ul> : <Empty><p>You have no notes yet.</p></Empty>}
    </Tile>
  );
}
