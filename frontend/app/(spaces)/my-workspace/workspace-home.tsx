"use client";

import { AlarmClock, ArrowRight, Bell, Building2, CalendarClock, Check, ChevronLeft, ChevronRight, CircleAlert, ClipboardList, FileSignature, FolderKanban, LayoutGrid, Lightbulb, ListChecks, ListTodo, MessagesSquare, Package, Plus, ShieldAlert, StickyNote, UserCheck, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useDemoProfile } from "@/app/workspace/demo-account/demo-storage";
import { useContinueWorking, useProjects } from "@/app/workspace/home/use-continue-working";
import { countryName } from "@/app/workspace/monitoring/monitoring-data";
import { useTrackedPackages } from "@/app/workspace/packages/use-tracked-packages";
import { codeLabel, methodLabel, planListSchema, riskLabels, stepLabels } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { usePlanData } from "@/app/workspace/planning/use-plans";
import { ProjectCard } from "@/app/workspace/projects/project-card";
import { summarizeProjectWork } from "@/app/workspace/projects/project-card-data";
import { save } from "@/app/workspace/workspace-projects";
import { messageOf, useApi } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { AddItem } from "../documents/add-item";
import { phases, phaseState, phaseWords, planUrl } from "../plans/phases";
import { anything, at, catalogSchema, catalogUrl, pageFor, send, taskSchema, tasksSchema, useContract, watchListSchema, whyMissing, workspaceSchema, type Attention, type Workspace } from "../shared/contract";
import { DateText, PageHead, Pending } from "../shared/ui";
import shared from "../shared/dashboard.module.css";
import own from "./overview.module.css";
import { AddWatch } from "./add-watch";
import "@/app/workspace/workspace.css";

/** What is going on across the parts of the workspace, one card for each. */
export function WorkspaceHome() {
  const [version, setVersion] = useState(0);
  const home = useContract("workspace", workspaceSchema, version);
  const refresh = () => setVersion((value) => value + 1);
  return <>
    <PageHead title="Overview" intro="Where you left off, and what needs you next."><Button asChild><Link href="/plans/new"><Plus aria-hidden="true" />Start a plan</Link></Button></PageHead>
    <div className={own.page}>
      <Continue home={home} />
      <div className={shared.cards}>
        <MyProjects />
        <MyRisk />
        <Actions home={home} />
        <MyTasks version={version} onChanged={refresh} />
        <WatchList />
        <RecentNotes home={home} onAdded={refresh} />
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

/** The plan changed last with its four phases, beside the packages and chats opened last. */
function Continue({ home }: { home: Home }) {
  const plan = home.data?.continue_plan;
  const recent = useContinueWorking(3);
  const ready = !!useDemoProfile();
  const phase = plan && (phases.find(({ id }) => id === plan.step) ?? phases[0]);
  return (
    <section className={shared.split} aria-labelledby="continue">
      <div className={shared.splitMain}>
        <div className={own.heroTop}>
          <div>
            <h2 id="continue">Continue where you left off</h2>
            {plan ? <><h3><Link href={planUrl(plan.id)}>{plan.name}</Link></h3><p>{[countryName(plan.country), plan.sector && codeLabel(plan.sector), plan.category && codeLabel(plan.category)].filter(Boolean).join(", ")}</p></> : null}
          </div>
          {plan && phase ? <Button asChild><Link href={planUrl(plan.id, phase.id)}>Continue with {phase.label}<ArrowRight aria-hidden="true" /></Link></Button> : null}
        </div>
        {!home.data ? <Pending what="your plan" error={home.error} retry={home.retry} />
          : plan ? <PlanProgress plan={plan} /> : <Empty><p>You have no open plan. A plan takes you from lessons to a signed brief in four phases.</p><Button asChild variant="outline"><Link href="/plans/new">Start a plan</Link></Button></Empty>}
      </div>
      <aside className={cn(shared.splitAside, own.recent)} aria-labelledby="recently-opened">
        <h2 id="recently-opened">Recently opened</h2>
        {recent.length ? <ul className={own.rows}>{recent.map(({ title, detail, href }) => <li key={href}>
          <span className={own.rowIcon}>{detail === "Chat" ? <MessagesSquare size={16} aria-hidden="true" /> : <Package size={16} aria-hidden="true" />}</span>
          <div className={own.rowText}><Link href={href}>{title}</Link><p>{detail}</p></div>
        </li>)}</ul> : <Empty><p>{ready ? "The packages and chats you open appear here." : "Loading your work…"}</p></Empty>}
      </aside>
    </section>
  );
}

function PlanProgress({ plan }: { plan: NonNullable<Workspace["continue_plan"]> }) {
  return <>
    <ol className={own.steps} aria-label="The four phases">{phases.map(({ id, label, Icon }) => {
      const state = phaseState(plan, id);
      return <li key={id} data-state={state}><Link href={planUrl(plan.id, id)} aria-current={state === "current" ? "step" : undefined}>
        <span>{state === "done" ? <Check size={16} aria-hidden="true" /> : <Icon size={16} aria-hidden="true" />}<strong>{label}</strong></span><small>{phaseWords[state]}</small>
      </Link></li>;
    })}</ol>
    <dl className={own.heroFacts}>
      <div><dt>Target date</dt><dd><DateText value={plan.target_date} /></dd></div>
      <div><dt>Delay risk</dt><dd>{plan.delay_risk ? <StatusBadge tone={plan.delay_risk}>{riskLabels[plan.delay_risk]}</StatusBadge> : "Not assessed"}</dd></div>
      {plan.method === undefined ? null : <div><dt>Method</dt><dd>{plan.method ? methodLabel(plan.method) : "Not set"}</dd></div>}
      <div><dt>Changed</dt><dd><DateText value={plan.updated_at} /></dd></div>
    </dl>
  </>;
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
        <ProjectCard key={project.id} project={project} catalogProject={catalog.data?.projects.find(({ projectId }) => projectId === project.reference)} today={today} work={summarizeProjectWork(tracked.followed, today)}
          onPin={() => { change({ pinned: !project.pinned }); setAt(0); }} onArchive={() => change({ archived: true })} onRename={() => router.push(`/workspace?edit=${encodeURIComponent(project.id)}`)} />
        {projects.length > 1 ? <div className={own.pager}>
          <button type="button" className={own.iconButton} aria-label="Previous project" disabled={!index} onClick={() => setAt(index - 1)}><ChevronLeft size={18} aria-hidden="true" /></button>
          <span role="status">{index + 1} of {projects.length}</span>
          <button type="button" className={own.iconButton} aria-label="Next project" disabled={index === projects.length - 1} onClick={() => setAt(index + 1)}><ChevronRight size={18} aria-hidden="true" /></button>
        </div> : null}
      </div> : <Empty><p>{ready ? "No projects yet." : "Loading projects…"}</p>{ready ? <Button asChild variant="outline"><Link href="/browse">Find a project</Link></Button> : null}</Empty>}
    </Tile>
  );
}

const levels = ["high", "medium", "low"] as const;
function MyRisk() {
  const { data, error, retry } = usePlanData("/plans?view=mine&limit=100", planListSchema);
  const open = data?.items.filter(({ status }) => status !== "signed") ?? [];
  const scored = levels.flatMap((level) => open.filter(({ delay_risk }) => delay_risk === level));
  const waiting = open.length - scored.length;
  return (
    <Tile id="my-risk" title="My risk" Icon={ShieldAlert} actions={<IconLink href="/plans" label="All plans" Icon={ClipboardList} />}>
      {!data ? <Pending what="risks" error={error} retry={retry} /> : !open.length ? <Empty><p>The delay risk of your open plans appears here.</p></Empty> : <>
        <dl className={cn(shared.levels, own.riskLevels)}>{levels.map((level) => {
          const count = open.filter(({ delay_risk }) => delay_risk === level).length;
          return <div key={level} data-level={level} data-some={count > 0}><dt>{riskLabels[level]}</dt><dd>{count}</dd></div>;
        })}</dl>
        <ul className={own.rows}>{(scored.length ? scored : open).slice(0, 3).map(({ id, name, step, delay_risk }) => <li key={id}>
          <div className={own.rowText}><Link href={planUrl(id, delay_risk ? "review" : undefined)}>{name}</Link><p>{stepLabels[step]}</p></div>
          {delay_risk ? <StatusBadge tone={delay_risk}>{riskLabels[delay_risk]}</StatusBadge> : <span className="text-sm text-muted-foreground">Not assessed</span>}
        </li>)}</ul>
        {scored.length && waiting ? <p className="mt-auto pt-3 text-sm text-muted-foreground">{waiting} {waiting === 1 ? "plan is" : "plans are"} not assessed yet.</p> : null}
      </>}
    </Tile>
  );
}

const kinds: Record<Attention["kind"], { label: string; Icon: LucideIcon }> = {
  due: { label: "Due soon", Icon: AlarmClock }, missing_step: { label: "Missing step", Icon: CircleAlert }, assigned: { label: "Assigned to you", Icon: UserCheck }, suggestion: { label: "Suggestion", Icon: Lightbulb },
};
function Actions({ home }: { home: Home }) {
  const [gone, setGone] = useState<string[]>([]);
  const [state, setState] = useState<{ busy?: string; error?: string; said?: string }>({});
  const items = home.data?.attention.filter(({ id }) => !gone.includes(id)) ?? [];
  async function close(item: Attention, status: "done" | "dismissed") {
    if (state.busy) return;
    setState({ busy: item.id });
    try {
      await send("PATCH", `workspace/recommendations/${at(item.id)}`, anything, { status });
      setGone((all) => [...all, item.id]);
      setState({ said: status === "done" ? `Done: ${item.title}` : `Dismissed: ${item.title}` });
    } catch (error) {
      setState({ error: messageOf(error) });
    }
  }
  return (
    <Tile id="recommended" title="Recommended actions" Icon={ListChecks} count={items.length}>
      <p role="status" className="sr-only">{state.said}</p>
      {state.error ? <p role="alert" className={own.problem}>{state.error}</p> : null}
      {!home.data ? <Pending what="actions" error={home.error} retry={home.retry} /> : items.length ? <ul className={own.rows}>{items.slice(0, 4).map((item) => {
        const { label, Icon } = kinds[item.kind];
        return <li key={item.id}>
          <span className={own.rowIcon} data-kind={item.kind}><Icon size={16} aria-hidden="true" /></span>
          <div className={own.rowText}><Link href={pageFor(item.route)}>{item.title}</Link><p>{label}{item.due_date ? <>, <DateText value={item.due_date} /></> : null}{item.reason && item.kind !== "assigned" ? <>. {item.reason}</> : null}</p></div>
          <div className={own.rowActions}>
            <button type="button" className={own.iconButton} aria-label={`Mark as done: ${item.title}`} title="Mark as done" onClick={() => close(item, "done")}><Check size={18} aria-hidden="true" /></button>
            <button type="button" className={own.iconButton} aria-label={`Dismiss: ${item.title}`} title="Dismiss" onClick={() => close(item, "dismissed")}><X size={18} aria-hidden="true" /></button>
          </div>
        </li>;
      })}</ul> : <Empty><p>{whyMissing(home.data, "attention") ?? "Nothing needs you right now."}</p></Empty>}
    </Tile>
  );
}

function MyTasks({ version, onChanged }: { version: number; onChanged: () => void }) {
  const { data, error, retry, replace } = useContract("workspace/tasks", tasksSchema, version);
  const [problem, setProblem] = useState("");
  const open = data?.items.filter(({ status }) => status === "open") ?? [];
  // The tasks with a date come first, soonest first.
  const first = [...open].sort((a, b) => (a.due_date ?? "9").localeCompare(b.due_date ?? "9")).slice(0, 4);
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
    <Tile id="my-tasks" title="My tasks" Icon={ListTodo} count={open.length} actions={<><AddItem kind="task" trigger={addButton("Add a task")} onAdded={onChanged} /><IconLink href="/documents?tab=tasks" label="All tasks" Icon={LayoutGrid} /></>}>
      {problem ? <p role="alert" className={own.problem}>{problem}</p> : null}
      {!data ? <Pending what="tasks" error={error} retry={retry} /> : first.length ? <ul className={own.rows}>{first.map(({ id, title, due_date }) => <li key={id}>
        <span className={own.rowIcon}><CalendarClock size={16} aria-hidden="true" /></span>
        <div className={own.rowText}><strong>{title}</strong><p>{due_date ? <>Due <DateText value={due_date} /></> : "No due date"}</p></div>
        <button type="button" className={own.iconButton} aria-label={`Mark as done: ${title}`} title="Mark as done" onClick={() => finish(id)}><Check size={18} aria-hidden="true" /></button>
      </li>)}</ul> : <Empty><p>You have no open tasks.</p></Empty>}
    </Tile>
  );
}

const watched = { project: FolderKanban, contract: FileSignature, supplier: Building2 };
function WatchList() {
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

function RecentNotes({ home, onAdded }: { home: Home; onAdded: () => void }) {
  const notes = home.data?.recent_notes ?? [];
  return (
    <Tile id="recent-notes" title="Recent notes" Icon={StickyNote} count={home.data?.counts.notes} actions={<><AddItem kind="note" trigger={addButton("Add a note")} onAdded={onAdded} /><IconLink href="/documents?tab=notes" label="All notes" Icon={LayoutGrid} /></>}>
      {!home.data ? <Pending what="notes" error={home.error} retry={home.retry} /> : notes.length ? <ul className={own.notes}>{notes.slice(0, 3).map(({ id, title, body, updated_at }) => <li key={id}>
        <Link href={`/documents/${at(id)}`}><strong>{title}</strong>{body.trim() !== title ? <p>{body}</p> : null}<small><DateText value={updated_at} /></small></Link>
      </li>)}</ul> : <Empty><p>You have no notes yet.</p></Empty>}
    </Tile>
  );
}
