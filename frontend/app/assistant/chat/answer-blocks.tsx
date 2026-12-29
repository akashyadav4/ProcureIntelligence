"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { useState } from "react";
import type { AnswerBlock, ChartBlock, Citation, MetricBlock, TableData } from "./chat-types";

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const withUnit = (value: string, unit?: string | null) => (unit ? `${value}${unit === "%" ? "" : " "}${unit}` : value);

export const formatDay = (date: string) => (Number.isNaN(Date.parse(date)) ? date : day.format(Date.parse(date)));

function DataTable({ title, data }: { title: string; data: TableData }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={title}>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {data.columns.map(({ key, label, type, unit }) => (
              <th key={key} scope="col" className={`border-b border-border px-2 py-2 font-semibold ${type === "number" ? "text-end" : "text-start"}`}>{label}{unit ? ` (${unit})` : ""}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, index) => (
            <tr key={index}>
              {data.columns.map(({ key, type }) => {
                const value = row[key];
                const shown = value === null || value === undefined ? "Not available" : typeof value === "number" ? number.format(value) : String(value);
                return <td key={key} className={`border-b border-border px-2 py-2 ${type === "number" ? "text-end tabular-nums" : ""}`}>{shown}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {data.truncated ? <p className="mt-2 text-xs text-muted-foreground">Showing {data.rows.length}{data.total_rows ? ` of ${number.format(data.total_rows)}` : ""} rows.</p> : null}
    </div>
  );
}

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
  const text = ({ low, high }: Bar) => withUnit(isRange ? `${number.format(low)} to ${number.format(high)}` : number.format(high), unit);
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
  const bars = barsOf(block);
  if (!bars) return <DataTable title={block.title} data={block.data} />;
  const unit = block.data.columns.find(({ key }) => key === block.y[0])?.unit;
  return (
    <>
      <button type="button" onClick={() => setAsTable(!asTable)} className="mb-3 min-h-8 cursor-pointer rounded-sm text-sm font-semibold text-primary hover:underline pointer-coarse:min-h-11">
        {asTable ? "View as chart" : "View as table"}
      </button>
      {asTable ? <DataTable title={block.title} data={block.data} /> : <BarChart bars={bars} unit={unit} description={block.description} isRange={block.chart_type === "range"} />}
    </>
  );
}

function Metric({ block }: { block: MetricBlock }) {
  const value = block.value_high ? `${number.format(block.value)} to ${number.format(block.value_high)}` : number.format(block.value);
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <p className="text-sm text-muted-foreground">{block.title}</p>
      <p className="text-2xl font-semibold">{withUnit(value, block.unit)}</p>
      {block.compared_with ? <p className="text-sm text-muted-foreground">{block.compared_with.label}: {withUnit(number.format(block.compared_with.value), block.unit)}</p> : null}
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

const names: Record<string, string> = { chart: "Chart", table: "Table", map: "Places", graph: "Connections" };

/** The visuals of an answer: key figures first, then the rest, one tab each when there are several. */
export function AnswerBlocks({ blocks, citations }: { blocks: AnswerBlock[]; citations: Citation[] }) {
  const metrics = blocks.filter((block) => block.type === "metric");
  const visuals = blocks.filter((block) => block.type !== "metric");
  const foot = (block: AnswerBlock) => {
    const sources = citations.filter(({ number: n }) => block.citation_numbers.includes(n)).map(({ number: n, title }) => `[${n}] ${title}`);
    return [sources.length ? `Source: ${sources.join(", ")}` : "", block.as_of ? `Data from ${formatDay(block.as_of)}` : ""].filter(Boolean).join(". ");
  };
  const body = (block: (typeof visuals)[number]) => (
    <>
      <h3 className="mb-3 font-semibold">{block.title}</h3>
      <Visual block={block} />
      <p className="mt-3 text-xs text-muted-foreground">{foot(block)}</p>
    </>
  );
  return (
    <>
      {metrics.length ? <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]">{metrics.map((block) => <Metric key={block.id} block={block} />)}</div> : null}
      {visuals.length === 1 ? <section className="rounded-lg border border-border bg-card p-4">{body(visuals[0])}</section> : null}
      {visuals.length > 1 ? (
        <Tabs.Root defaultValue={visuals[0].id} className="rounded-lg border border-border bg-card p-4">
          <Tabs.List aria-label="Data in this answer" className="mb-4 flex flex-wrap gap-1 border-b border-border">
            {visuals.map((block) => (
              <Tabs.Trigger key={block.id} value={block.id} className="-mb-px min-h-10 cursor-pointer border-b-2 border-transparent px-3 text-sm font-semibold text-muted-foreground hover:text-foreground data-[state=active]:border-primary data-[state=active]:text-primary pointer-coarse:min-h-11">
                {names[block.type]}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          {visuals.map((block) => <Tabs.Content key={block.id} value={block.id}>{body(block)}</Tabs.Content>)}
        </Tabs.Root>
      ) : null}
    </>
  );
}
