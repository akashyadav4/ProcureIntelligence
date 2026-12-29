"use client";

import { ArrowUpRight, Circle, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/app/workspace/monitoring/monitoring-data";
import { packageTabUrl, projectUrl } from "@/app/workspace/pixie/companion-navigation";
import { riskLabels } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { Ring } from "./charts";
import { at, ratingTone, risksSchema, useContract, type Level, type ProjectRisk } from "./contract";
import { causesOf, countLevels, levelMeaning, levels, percentText, riskItems, share, type Cause, type RiskItem } from "./risk-causes";
import { RiskSummary } from "./risk-visuals";
import own from "./risk.module.css";
import styles from "./spaces.module.css";
import { Pending } from "./ui";

const FIRST = 3;
const icons = { high: TriangleAlert, medium: Info, low: Circle };
/** A package's ID without its project's. */
const shortId = (packageId: string) => packageId.split("/").slice(1).join("/");
/** The page of a project in the workspace, for the projects that are in it. */
export type Homes = Map<string, string>;

/** High, medium and low. Choosing one shows what causes the risks of that level. */
export function RiskLevels({ projects, homes, level, onLevel }: { projects: ProjectRisk[]; homes: Homes; level?: Level; onLevel: (level: Level) => void }) {
  const items = riskItems(projects);
  const counts = countLevels(items);
  const shown = level ?? levels.find((item) => counts[item]) ?? "high";
  // The list is further down the page, so a number on the map also brings it into view, once its risks are drawn.
  const heading = useRef<HTMLHeadingElement>(null);
  const jump = useRef(false);
  useEffect(() => {
    if (jump.current) heading.current?.scrollIntoView();
    jump.current = false;
  }, [shown]);
  const show = (next: Level) => {
    if (next === shown) return heading.current?.scrollIntoView();
    jump.current = true;
    onLevel(next);
  };
  const summary = <RiskSummary projects={projects} items={items} onLevel={show} />;
  if (!items.length) return <>{summary}<p className={styles.muted}>The rules found nothing late or missing. This is not the same as no risk.</p></>;
  const causes = causesOf(items, shown);
  return <>
    {summary}
    <div className={own.levels} role="group" aria-label="Level of risk">{levels.map((item) => {
      const Icon = icons[item];
      return <button key={item} type="button" data-level={item} aria-pressed={item === shown} onClick={() => onLevel(item)}>
        <span><Icon size={16} aria-hidden="true" />{riskLabels[item]}</span><strong>{counts[item]}</strong><small>{percentText(counts[item], items.length)} of all risks</small>
      </button>;
    })}</div>
    <section className={styles.card} aria-labelledby="risk-causes">
      <h2 ref={heading} id="risk-causes" className="scroll-mt-28 text-lg font-semibold">What causes the {shown} risks</h2>
      <p className={`${styles.muted} mt-1 mb-4`}>{levelMeaning[shown]}</p>
      <div aria-live="polite">{causes.length
        ? <ul className={styles.lines}>{causes.map((cause) => <CauseRow key={shown + cause.rule} cause={cause} homes={homes} total={counts[shown]} many={projects.length > 1} />)}</ul>
        : <p>There are no {shown} risks.</p>}</div>
    </section>
  </>;
}

function CauseRow({ cause: { label, kind, about, items, percent }, homes, total, many }: { cause: Cause; homes: Homes; total: number; many: boolean }) {
  const [all, setAll] = useState(false);
  const rows = all ? items : items.slice(0, FIRST);
  return <li>
    <div className={own.cause}>
      <div><h3>{label}</h3><p>{kind}{about ? `. ${about}` : ""}</p></div>
      <p className={own.share}><strong>{items.length}</strong> of {total} ({percentText(items.length, total)})</p>
    </div>
    <span className={own.bar} aria-hidden="true"><i style={{ width: `${percent}%` }} /></span>
    <ul className={own.items}>{rows.map((item) => <Item key={item.id} item={item} home={homes.get(item.project_id)} many={many} />)}</ul>
    {items.length > FIRST ? <Button type="button" variant="outline" className="mt-3" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${items.length}`}</Button> : null}
  </li>;
}

/** What happened, in one line. The cause above already explains a late step, so only its date is left to say. */
const inShort = ({ rule, title, reason, since }: RiskItem) => (since && ["milestone_overdue", "completion_overdue"].includes(rule) ? `${title}, since ${formatDate(since)}.` : reason.replace(/\b\d{4}-\d{2}-\d{2}\b/g, formatDate));

function Item({ item, item: { package_id, package_name, project, source }, home, many }: { item: RiskItem; home?: string; many: boolean }) {
  const name = package_id ? package_name ?? shortId(package_id) : project;
  const href = home && (package_id ? packageTabUrl(`${home}&package=${encodeURIComponent(package_id)}`, "lessons") : home);
  return <li>
    {href ? <Link className={styles.link} href={href}>{name}</Link> : <strong>{name}</strong>}
    <p>{inShort(item)}</p>
    {(many && package_id) || source?.url ? <p>{many && package_id ? `${project}. ` : null}{source?.url ? <a className={styles.link} href={source.url} target="_blank" rel="noreferrer">{source.title}<ArrowUpRight className="inline size-3.5" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a> : null}</p> : null}
  </li>;
}

export function Stat({ label, value, percent, note }: { label: string; value: string; percent?: number; note: string }) {
  return <div className={own.stat}><div><dt>{label}</dt><dd>{value}</dd><small>{note}</small></div>{percent === undefined ? null : <Ring percent={percent} />}</div>;
}

/** The figures of one project beside its risks: what needs action, the money paid and the packages finished. */
export function ProjectStats({ project: { loaded, rating, paid, finished, warnings }, rated }: { project: ProjectRisk; /** The gauge already shows its rating. */ rated?: boolean }) {
  if (!loaded) return <p role="alert" className={styles.error}>The risk of this project could not be loaded.</p>;
  const { high } = countLevels(warnings);
  const done = finished && share(finished.done, finished.total);
  return <>
    <dl className={own.stats}>
      <Stat label="Act now" value={String(high)} note={high === 1 ? "High risk to check first" : "High risks to check first"} />
      <Stat label="Money paid" value={paid ? `${paid.percent}%` : "No data"} percent={paid?.percent} note={paid ? `Of the loan${paid.as_of ? `, as of ${formatDate(paid.as_of)}` : ""}` : "The backend has no payments for this project"} />
      <Stat label="Packages recorded as finished" value={done == null ? "No data" : `${done}%`} percent={done ?? undefined} note={finished ? `${finished.done} of ${finished.total} in the procurement plans, without cancelled ones` : "The backend has no procurement plan for this project"} />
    </dl>
    {rated ? null : <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">{rating ? <><StatusBadge tone={ratingTone(rating.value)}>{rating.value} risk</StatusBadge>World Bank rating in progress report {rating.report_no}, {formatDate(rating.reported_on)}</> : "No progress report gives a risk rating for this project."}</p>}
  </>;
}

export function RiskNote() {
  return <p className={styles.notice}><Info size={18} aria-hidden="true" /><span>These risks come from fixed rules on public records, so a step may be finished and not recorded. A procurement specialist has not approved the limits yet. Cost and market risks are not checked yet.</span></p>;
}

/** The risk of one project, inside its own page in the workspace. */
export function ProjectRiskSection({ reference, workspaceId }: { reference: string; workspaceId: string }) {
  const { data, error, retry } = useContract(`risk?project_id=${at(reference)}`, risksSchema);
  const [level, setLevel] = useState<Level>();
  const project = data?.items[0];
  if (!data) return <Pending what="risks" error={error} retry={retry} />;
  if (!project) return <p className={styles.muted}>The backend has no risk records for this project.</p>;
  return <div className={styles.stack}>
    <ProjectStats project={project} rated={project.loaded} />
    {project.loaded ? <RiskLevels projects={[project]} homes={new Map([[reference, projectUrl(workspaceId)]])} level={level} onLevel={setLevel} /> : null}
    <RiskNote />
  </div>;
}
