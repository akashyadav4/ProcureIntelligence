"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { ArrowUpRight, Circle, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { sourceUrl } from "@/app/workspace/monitoring/monitoring-data";
import type { AnswerBlock, ChartBlock, Citation, Column, MetricBlock, TableData } from "./chat-types";

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const withUnit = (value: string, unit?: string | null) => (unit ? `${value}${unit === "%" ? "" : " "}${unit}` : value);

const short = new Intl.NumberFormat("en", { notation: "compact", compactDisplay: "long", maximumFractionDigits: 1 });
/** An amount in words: "USD 19 million", "98%", "59 days". */
export const amount = (value: number, unit?: string | null) => (unit === "USD" ? `USD ${short.format(value)}` : withUnit(number.format(value), unit));

export const formatDay = (date: string) => (Number.isNaN(Date.parse(date)) ? date : day.format(Date.parse(date)));

const FIRST = 10;
const DATE = /^\d{4}-\d{2}-\d{2}/;
const levelIcons: Record<string, LucideIcon> = { High: TriangleAlert, Medium: Info, Low: Circle };

/** One cell in words: dates as dates, money without cents, and a dash with its meaning for what is not recorded. */
export function cellText(value: unknown, { type, unit }: Pick<Column, "type" | "unit">) {
  if (value === null || value === undefined || value === "") return null;
  if (type === "date" && DATE.test(String(value))) return formatDay(String(value).slice(0, 10));
  if (typeof value === "number") return unit === "USD" ? whole.format(value) : number.format(value);
  return String(value);
}

function Cell({ column, row, first }: { column: Column; row: Record<string, unknown>; first: boolean }) {
  const text = cellText(row[column.key], column);
  if (text === null) return <span className="text-muted-foreground"><span aria-hidden>–</span><span className="sr-only">Not recorded</span></span>;
  const Icon = column.key === "level" ? levelIcons[text] : undefined;
  if (Icon) return <span className="inline-flex items-center gap-1.5 font-semibold whitespace-nowrap"><Icon aria-hidden className="size-4 shrink-0" />{text}</span>;
  if (column.key === "status") return <span className="inline-block rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">{text}</span>;
  const url = first && typeof row.url === "string" ? sourceUrl(row.url) : undefined;
  if (url) return <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-primary underline underline-offset-2">{text} <ArrowUpRight aria-hidden className="inline size-3.5" /></a>;
  return text;
}

/** A table after the design rules: how many rows, units in the headings, numbers to the right. Long ones open on demand. */
function DataTable({ title, data }: { title: string; data: TableData }) {
  const [all, setAll] = useState(false);
  const total = Math.max(data.total_rows ?? 0, data.rows.length);
  const rows = all ? data.rows : data.rows.slice(0, FIRST);
  const wide = (column: Column, index: number) => index === 0 && column.type === "string" && column.key !== "level" ? "min-w-56" : column.type === "string" ? "min-w-28" : "whitespace-nowrap";
  return (
    <>
      <p className="mb-2 text-sm text-muted-foreground">{rows.length < total ? `Showing ${rows.length} of ${number.format(total)}` : `${number.format(total)} ${total === 1 ? "row" : "rows"}`}</p>
      <div className="overflow-x-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label={title}>
        <table className="w-full border-collapse text-sm">
          <thead className="bg-muted">
            <tr>
              {data.columns.map(({ key, label, type, unit }) => (
                <th key={key} scope="col" className={`px-3 py-2.5 align-bottom font-semibold whitespace-nowrap ${type === "number" ? "text-end" : "text-start"}`}>{label}{unit ? ` (${unit})` : ""}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t border-border hover:bg-accent/50">
                {data.columns.map((column, place) => (
                  <td key={column.key} className={`px-3 py-2.5 align-top ${column.type === "number" ? "text-end tabular-nums" : ""} ${wide(column, place)}`}><Cell column={column} row={row} first={place === 0} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.rows.length > FIRST ? (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="mt-3 min-h-9 cursor-pointer rounded-lg border border-border px-3 text-sm font-semibold text-primary hover:border-primary pointer-coarse:min-h-11">
          {all ? `Show the first ${FIRST}` : `Show ${data.rows.length} rows`}
        </button>
      ) : null}
    </>
  );
}

const MOST_BARS = 8;
type Bar = { label: string; low: number; high: number };

/** The bars of a chart, or null when it is a kind the chat shows as a table. */
export function barsOf({ chart_type, series, x, y, data }: ChartBlock): Bar[] | null {
  const isRange = chart_type === "range" && y.length === 2;
  if (series || !(isRange || (chart_type === "bar" && y.length === 1))) return null;
  const bars = data.rows.map((row) => ({ label: String(row[x] ?? ""), low: isRange ? row[y[0]] : 0, high: row[isRange ? y[1] : y[0]] }));
  const drawable = bars.length > 0 && bars.length <= 20 && bars.every(({ low, high }) => typeof low === "number" && typeof high === "number" && low >= 0 && high >= low);
  return drawable ? (bars as Bar[]) : null;
}

function BarChart({ bars, unit, description, isRange }: { bars: Bar[]; unit?: string | null; description: string; isRange: boolean }) {
  const top = Math.max(...bars.map(({ high }) => high)) || 1;
  const share = (value: number) => `calc((100% - 8rem) * ${value / top})`;
  const text = ({ low, high }: Bar) => (isRange ? withUnit(`${number.format(low)} to ${number.format(high)}`, unit) : amount(high, unit));
  return (
    <div className="@container">
      <p className="sr-only">{description}</p>
      <ul className="flex flex-col gap-3 text-sm">
        {bars.map((bar) => (
          <li key={bar.label} title={`${bar.label}: ${text(bar)}`} className="group grid items-center gap-x-3 gap-y-1 @lg:grid-cols-[minmax(0,12rem)_1fr]">
            <span className="break-words">{bar.label}</span>
            <span className="flex items-center gap-2">
              {/* The longest bar leaves room for its value after it. */}
              <span aria-hidden className="h-5 shrink-0" style={{ width: share(bar.low) }} />
              <span aria-hidden className={`h-5 min-w-0.5 shrink-0 bg-primary transition-opacity group-hover:opacity-80 ${isRange ? "rounded-sm" : "-ms-2 rounded-e-sm"}`} style={{ width: share(bar.high - bar.low) }} />
              <span className="whitespace-nowrap font-semibold tabular-nums">{text(bar)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Chart({ block }: { block: ChartBlock }) {
  const [asTable, setAsTable] = useState(false);
  const every = barsOf(block);
  // Time is shown whole; of other groups the largest ones, with the rest in the table.
  const bars = every && (block.x === "year" ? every : every.slice(0, MOST_BARS));
  if (!every || !bars) return <DataTable title={block.title} data={block.data} />;
  const unit = block.data.columns.find(({ key }) => key === block.y[0])?.unit;
  return (
    <>
      <button type="button" onClick={() => setAsTable(!asTable)} className="mb-3 min-h-8 cursor-pointer rounded-sm text-sm font-semibold text-primary hover:underline pointer-coarse:min-h-11">
        {asTable ? "View as chart" : "View as table"}
      </button>
      {asTable ? <DataTable title={block.title} data={block.data} /> : <>
        <BarChart bars={bars} unit={unit} description={block.description} isRange={block.chart_type === "range"} />
        {bars.length < every.length ? <p className="mt-3 text-sm text-muted-foreground">The first {bars.length} of {every.length}. The table has them all.</p> : null}
      </>}
    </>
  );
}

function Metric({ block }: { block: MetricBlock }) {
  const value = block.value_high ? withUnit(`${number.format(block.value)} to ${number.format(block.value_high)}`, block.unit) : amount(block.value, block.unit);
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <p className="text-sm text-muted-foreground">{block.title}</p>
      <p className="text-xl leading-snug font-semibold tabular-nums">{value}</p>
      {block.compared_with ? <p className="text-sm text-muted-foreground">{block.compared_with.label}: {amount(block.compared_with.value, block.unit)}</p> : null}
    </div>
  );
}

function Visual({ block }: { block: Exclude<AnswerBlock, MetricBlock> }) {
  if (block.type === "chart") return <Chart block={block} />;
  if (block.type === "table") return <DataTable title={block.title} data={block.data} />;
  if (block.type === "map") {
    // The contract sends place names and codes, not shapes, so places show as a table for now.
    return <DataTable title={block.title} data={{
      columns: [{ key: "label", label: block.level === "country" ? "Country" : "Region", type: "string" }, { key: "value", label: block.value_label ?? "Value", type: "number", unit: block.unit }],
      rows: block.places, truncated: block.truncated,
    }} />;
  }
  return <p>{block.description}</p>;
}

const names: Record<string, string> = { chart: "Chart", map: "Places", graph: "Connections" };

/** The key figures of an answer, a card each. */
export function Figures({ blocks }: { blocks: AnswerBlock[] }) {
  const metrics = blocks.filter((block) => block.type === "metric");
  return metrics.length ? <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">{metrics.map((block) => <Metric key={block.id} block={block} />)}</div> : null;
}

/** The visuals of an answer: key figures first, then the rest, one tab each when there are several. */
export function AnswerBlocks({ blocks, citations }: { blocks: AnswerBlock[]; citations: Citation[] }) {
  const visuals = blocks.filter((block) => block.type !== "metric");
  const foot = (block: AnswerBlock) => {
    const sources = citations.filter(({ number: n }) => block.citation_numbers.includes(n)).map(({ number: n, title }) => `[${n}] ${title}`);
    return [sources.length ? `Source: ${sources.join(", ")}` : "", block.as_of ? `Data from ${formatDay(block.as_of)}` : ""].filter(Boolean).join(". ");
  };
  const body = (block: (typeof visuals)[number]) => (
    <>
      <h3 className="mb-1 font-semibold">{block.title}</h3>
      <Visual block={block} />
      <p className="mt-3 text-xs text-muted-foreground">{foot(block)}</p>
    </>
  );
  return (
    <>
      <Figures blocks={blocks} />
      {visuals.length === 1 ? <section className="rounded-lg border border-border bg-card p-4">{body(visuals[0])}</section> : null}
      {visuals.length > 1 ? (
        <Tabs.Root defaultValue={visuals[0].id} className="rounded-lg border border-border bg-card p-4">
          <Tabs.List aria-label="Data in this answer" className="mb-4 flex flex-wrap gap-1 border-b border-border">
            {visuals.map((block) => (
              <Tabs.Trigger key={block.id} value={block.id} className="-mb-px min-h-10 cursor-pointer border-b-2 border-transparent px-3 text-sm font-semibold text-muted-foreground hover:text-foreground data-[state=active]:border-primary data-[state=active]:text-primary pointer-coarse:min-h-11">
                {block.type === "table" ? block.title : names[block.type]}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          {visuals.map((block) => <Tabs.Content key={block.id} value={block.id}>{body(block)}</Tabs.Content>)}
        </Tabs.Root>
      ) : null}
    </>
  );
}
