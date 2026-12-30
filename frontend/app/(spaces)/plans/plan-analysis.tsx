"use client";

import { ArrowUpRight, BadgeCheck, CalendarClock, CircleDollarSign, FileText, Hammer, Handshake, Info, Package, ShoppingCart, Timer, Users, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDate, procurementMethod } from "@/app/workspace/monitoring/monitoring-data";
import { at, planAnalysisSchema, useContract, type PlanAnalysis as Analysis, type PlanGroup } from "../shared/contract";
import { Pairs, Versus, type Side } from "../shared/charts";
import { percentText, share } from "../shared/risk-causes";
import { Stat } from "../shared/risk-levels";
import risk from "../shared/risk.module.css";
import styles from "../shared/spaces.module.css";
import { Card, DataTable, Pending } from "../shared/ui";

const FIRST = 5;
const short = new Intl.NumberFormat("en", { notation: "compact", compactDisplay: "long", maximumFractionDigits: 1 });
const usd = (value: number) => `USD ${short.format(value)}`;
const dayWords = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;
const lateWords = (days: number) => (days > 0 ? `${dayWords(days)} late` : days < 0 ? `${dayWords(-days)} early` : "On time");
/** How the contracts compare with the estimates of the same packages. */
function againstEstimate({ estimated_usd, contract_usd }: Analysis["signed"]) {
  const change = Math.round((contract_usd / estimated_usd - 1) * 100);
  return change ? `${Math.abs(change)}% ${change > 0 ? "above" : "below"} their estimate` : "the same as their estimate";
}

/** What the published procurement plans of one project show: how much, how things are bought and which steps run late. */
export function PlanAnalysis({ reference }: { reference: string }) {
  const { data, error, retry } = useContract(`plan-analysis?project_id=${at(reference)}`, planAnalysisSchema);
  if (!data) return <Pending what="the plan analysis" error={error} retry={retry} />;
  const { packages, signed, tender, steps, newest } = data;
  if (!packages.total) return <p className={styles.muted}>The backend has no procurement plan for this project.</p>;
  const done = share(packages.finished, packages.total);
  return <div className={styles.stack}>
    <div className="@container"><dl className="grid gap-4 @md:grid-cols-2 @5xl:grid-cols-4">
      <Stat label="Packages in the plans" value={String(packages.total)} percent={done} note={`${packages.finished} finished (${done}%), cancelled ones left out`} />
      <Stat label="Estimated value" value={usd(packages.estimated_usd)} note="All packages in the plans" />
      <Stat label="Contracts signed" value={signed.count ? usd(signed.contract_usd) : "No data"} note={signed.count ? `${signed.count} packages, ${againstEstimate(signed)}` : "No package has both an estimate and a contract"} />
      <Stat label="Usual time to contract" value={tender ? dayWords(tender.days) : "No data"} note={tender ? `From notice to signing, in ${tender.count} packages` : "Too few packages have both dates"} />
    </dl></div>
    <Compare groups={data.categories} />
    <Estimates data={data} />
    <Bought data={data} total={packages.total} />
    <Steps steps={steps} />
    <p className={styles.notice}><Info size={18} aria-hidden="true" /><span>
      This comes from the public procurement plans, notices and contracts{newest?.published_on ? <>. The newest plan is from {newest.url
        ? <a className={styles.link} href={newest.url} target="_blank" rel="noreferrer">{formatDate(newest.published_on)}<ArrowUpRight className="inline size-3.5" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a>
        : formatDate(newest.published_on)}</> : null}. “Usual” is the middle value: half took longer. Steps with no actual date are not counted.
    </span></p>
  </div>;
}

/** The steps that slip the most, first. */
function Steps({ steps }: { steps: Analysis["steps"] }) {
  const [all, setAll] = useState(false);
  const most = Math.max(1, ...steps.map(({ days_late }) => days_late));
  const [worst] = steps;
  return <Card title="Which steps run late">
    {!worst ? <p className={styles.muted}>Too few steps have both a planned and an actual date.</p> : <>
      <p className={`${styles.muted} -mt-3 mb-4`}>{worst.days_late > 0 ? <><strong>{worst.name}</strong> slips the most: usually {dayWords(worst.days_late)} after its planned date.</> : "The steps usually keep to their planned dates."}</p>
      <ul className={styles.lines}>{(all ? steps : steps.slice(0, FIRST)).map(({ name, days_late, late, count }) => <li key={name}>
        <div className={risk.cause}>
          <div><h3>{name}</h3><p>{late} of {count} were late ({percentText(late, count)})</p></div>
          <p className={risk.share}>Usually <strong>{lateWords(days_late)}</strong></p>
        </div>
        <span className={risk.bar} aria-hidden="true"><i style={{ width: `${Math.max(0, days_late / most) * 100}%` }} /></span>
      </li>)}</ul>
      {steps.length > FIRST ? <Button type="button" variant="outline" className="mt-4" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${steps.length} steps`}</Button> : null}
    </>}
  </Card>;
}

const views = [["methods", "By method"], ["categories", "By category"]] as const;
type View = (typeof views)[number][0];
const nameIn = (view: View, name: string | null | undefined) => (view === "methods" ? procurementMethod(name ?? null) : name ?? "Not reported");
const Switch = ({ view, setView }: { view: View; setView: (view: View) => void }) => <div className={styles.chips} role="group" aria-label="Group by">
  {views.map(([key, label]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}
</div>;
const icons: Record<string, LucideIcon> = { Goods: Package, Works: Hammer, "Consultant Services": Users, RFB: FileText, RFQ: ShoppingCart, INDV: Users, QCBS: BadgeCheck, DIR: Handshake };

/** One fact of two groups. The longer bar is the higher number of that row, so rows of different units can share a chart. */
function fact(name: string, Icon: LucideIcon, [left, right]: (number | null)[], words: (value: number) => string) {
  const most = Math.max(left ?? 0, right ?? 0) || 1;
  const side = (value: number | null): Side => (value === null ? { size: 0, text: "Too few dates" } : { size: value / most, text: words(value) });
  return { name, Icon, left: side(left), right: side(right) };
}
const portion = (part: number, whole: number) => (whole ? (part / whole) * 100 : null);

/** Two kinds of purchase, side by side. */
function Compare({ groups }: { groups: PlanGroup[] }) {
  const [at, setAt] = useState(0);
  const known = groups.filter(({ name }) => name).slice(0, 3);
  const pairs = known.flatMap((left, index) => known.slice(index + 1).map((right) => [left, right]));
  const pair = pairs[at];
  if (!pair) return null;
  const [left, right] = pair;
  const both = (value: (group: PlanGroup) => number | null) => pair.map(value);
  const inPercent = (value: number) => `${Math.round(value)}%`;
  return <Card title={`${left.name} and ${right.name} compared`} action={pairs.length > 1 ? <div className={styles.chips} role="group" aria-label="Compare">
    {pairs.map(([a, b], index) => <button key={`${a.name}${b.name}`} type="button" aria-pressed={index === at} onClick={() => setAt(index)}>{a.name} and {b.name}</button>)}
  </div> : null}>
    <Versus label={`${left.name} and ${right.name}`} left={left.name!} right={right.name!} rows={[
      fact("Packages", Package, both(({ packages }) => packages), String),
      fact("Estimated value", CircleDollarSign, both(({ estimated_usd }) => estimated_usd), usd),
      fact("Finished", BadgeCheck, both(({ finished, packages }) => portion(finished, packages)), inPercent),
      fact("Usual time to contract", Timer, both(({ days }) => days), dayWords),
      fact("Contracts signed late", CalendarClock, both(({ signing }) => portion(signing.late, signing.count)), inPercent),
    ]} />
    <p className={`${styles.muted} mt-4`}>In each row the longer bar is the higher number. “Signed late” counts contracts with a planned and an actual date: {left.signing.count} for {left.name}, {right.signing.count} for {right.name}.</p>
  </Card>;
}

/** What was planned against what was signed, for the packages that have both. */
function Estimates({ data }: { data: Analysis }) {
  const [view, setView] = useState<View>("categories");
  const rows = data[view].filter(({ signed }) => signed.count).sort((a, b) => b.signed.contract_usd - a.signed.contract_usd);
  if (!rows.length) return null;
  const most = Math.max(...rows.flatMap(({ signed }) => [signed.estimated_usd, signed.contract_usd]));
  return <Card title="Estimates and signed contracts" action={<Switch view={view} setView={setView} />}>
    <Pairs label="Estimated and signed value" first="Estimated in the plan" second="Signed in the contract" rows={rows.map(({ name, signed }) => ({
      name: nameIn(view, name), note: `${signed.count} ${signed.count === 1 ? "package" : "packages"}, ${againstEstimate(signed)}`,
      first: { size: signed.estimated_usd / most, text: usd(signed.estimated_usd) }, second: { size: signed.contract_usd / most, text: usd(signed.contract_usd) },
    }))} />
    <p className={`${styles.muted} mt-4`}>Only packages with both an estimate and a contract, so each pair of bars is about the same packages.</p>
  </Card>;
}

function Bought({ data, total }: { data: Analysis; total: number }) {
  const [view, setView] = useState<View>("methods");
  const nameOf = (name: string | null | undefined) => nameIn(view, name);
  const value = data.packages.estimated_usd;
  const shares = data[view].slice(0, FIRST);
  // Both sides use one scale here: a full bar would be all packages, or all the money.
  const of = (part: number, whole: number): Side => ({ size: whole ? part / whole : 0, text: percentText(part, whole) });
  return <Card title="How things are bought" action={<Switch view={view} setView={setView} />}>
    {value && shares.length > 1 ? <div className="mb-8"><Versus label="Share of packages and share of value" left="Share of packages" right="Share of value" rows={shares.map(({ name, packages, estimated_usd }) => ({
      name: nameOf(name), Icon: icons[name ?? ""] ?? FileText, left: of(packages, total), right: of(estimated_usd, value),
    }))} /></div> : null}
    <DataTable caption={`Packages ${view === "methods" ? "by method" : "by category"}`} rows={data[view]} rowKey={({ name }) => name ?? ""} columns={[
      { label: view === "methods" ? "Method" : "Category", cell: ({ name }) => <>{nameOf(name)}{view === "methods" && name && nameOf(name) !== name ? <small>{name}</small> : null}</> },
      { label: "Packages", number: true, cell: ({ packages }) => `${packages} (${percentText(packages, total)})` },
      { label: "Estimated value", number: true, cell: ({ estimated_usd }) => usd(estimated_usd) },
      { label: "Usual time to contract", number: true, cell: ({ days, timed }) => days === null ? <span className={styles.muted}>Too few dates</span> : <>{dayWords(days)}<small>{timed} packages</small></> },
    ]} />
  </Card>;
}
