import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import own from "./charts.module.css";

/* Small charts in plain HTML. Every bar has its value in words beside it, so nothing depends on colour or on hovering.
   `size` is the length of a bar, from 0 to 1. */

export type Side = { size: number; text: string };
const percent = (size: number) => `${Math.min(1, Math.max(0, size)) * 100}%`;
const Bar = ({ size, tone }: { size: number; tone: string }) => (size > 0 ? <i className={own.bar} data-tone={tone} aria-hidden="true" style={{ width: percent(size) }} /> : <i className={own.none} aria-hidden="true" />);

function Legend({ names }: { names: [string, string][] }) {
  return <ul className={own.legend}>{names.map(([tone, name]) => <li key={name}><i data-tone={tone} aria-hidden="true" />{name}</li>)}</ul>;
}

/** Two sides compared back to back, with what is compared in the middle. */
export function Versus({ label, left, right, rows }: { label: string; left: string; right: string; rows: { name: string; Icon: LucideIcon; left: Side; right: Side }[] }) {
  return (
    <div className={`${own.chart} ${own.versus}`}>
      <div className={own.sides} aria-hidden="true"><strong data-tone="a">{left}</strong><span>vs</span><strong data-tone="b">{right}</strong></div>
      <ul aria-label={label}>{rows.map(({ name, Icon, left: a, right: b }, index) => <li key={index}>
        <p className={own.middle}><span className={own.icon}><Icon size={18} aria-hidden="true" /></span>{name}</p>
        {([["a", left, a], ["b", right, b]] as const).map(([tone, side, { size, text }]) => <p key={tone} className={own.side} data-side={tone}>
          <span className="sr-only">{side}: </span><strong>{text}</strong><Bar size={size} tone={tone} />
        </p>)}
      </li>)}</ul>
    </div>
  );
}

/** Two values of each group, one bar under the other. */
export function Pairs({ label, first, second, rows }: { label: string; first: string; second: string; rows: { name: string; note?: ReactNode; first: Side; second: Side }[] }) {
  return (
    <div className={`${own.chart} ${own.pairs}`}>
      <Legend names={[["base", first], ["main", second]]} />
      <ul aria-label={label}>{rows.map(({ name, note, first: a, second: b }, index) => <li key={index}>
        <p className={own.name}><strong>{name}</strong>{note ? <span>{note}</span> : null}</p>
        <div>{([["base", first, a], ["main", second, b]] as const).map(([tone, side, { size, text }]) => <p key={tone} className={own.line}>
          <span className="sr-only">{side}: </span><span className={own.track}><Bar size={size} tone={tone} /></span><strong>{text}</strong>
        </p>)}</div>
      </li>)}</ul>
    </div>
  );
}

/** One bar for each item. The marked one stands out; `line` is a value to compare them with. */
export function Bars({ label, rows, line }: { label: string; rows: { id: string; name: string; href?: string; marked?: boolean; bar: Side }[]; line?: Side }) {
  return (
    <div className={`${own.chart} ${own.bars}`}>
      {line ? <p className={own.lineKey}><i aria-hidden="true" />{line.text}</p> : null}
      <ul aria-label={label}>{rows.map(({ id, name, href, marked, bar }) => <li key={id} data-marked={marked}>
        <p className={own.name}>{href ? <Link href={href} title={name}>{name}</Link> : <strong title={name}>{name}</strong>}</p>
        <p className={own.line}>
          <span className={own.track}><Bar size={bar.size} tone={marked ? "b" : "a"} />{line ? <i className={own.mark} aria-hidden="true" style={{ insetInlineStart: percent(line.size) }} /> : null}</span>
          <strong>{bar.text}</strong>
        </p>
      </li>)}</ul>
    </div>
  );
}

export type Tone = "active" | "finished" | "stale" | "other";
/** One bar split into its parts, with a key that gives each part's name and number. */
export function Split({ label, parts }: { label: string; parts: { name: string; value: number; tone: Tone }[] }) {
  const shown = parts.filter(({ value }) => value > 0);
  if (!shown.length) return null;
  return (
    <div className={`${own.chart} ${own.split}`}>
      <div className={own.whole} role="img" aria-label={`${label}: ${shown.map(({ name, value }) => `${value} ${name}`).join(", ")}`}>
        {shown.map(({ name, value, tone }) => <i key={name} data-tone={tone} title={`${value} ${name}`} style={{ flexGrow: value }} />)}
      </div>
      <ul className={own.legend} aria-hidden="true">{shown.map(({ name, value, tone }) => <li key={name}><i data-tone={tone} /><strong>{value}</strong> {name}</li>)}</ul>
    </div>
  );
}

/** The packages of a project by status. */
export const statusParts = (counts: Record<"active" | "finished" | "stale" | "replaced", number>): { name: string; value: number; tone: Tone }[] => [
  { name: "active", value: counts.active, tone: "active" }, { name: "finished", value: counts.finished, tone: "finished" },
  { name: "stale", value: counts.stale, tone: "stale" }, { name: "replaced", value: counts.replaced, tone: "other" },
];

const ROUND = 2 * Math.PI * 20;
/** A share of a whole as a ring. The number stands beside it. */
export function Ring({ percent: value }: { percent: number }) {
  return (
    <svg className={own.ring} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="20" />
      {value > 0 ? <circle cx="24" cy="24" r="20" data-part="value" strokeDasharray={`${(Math.min(100, value) / 100) * ROUND} ${ROUND}`} /> : null}
    </svg>
  );
}
