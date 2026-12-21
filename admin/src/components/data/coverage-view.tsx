"use client";

import { useMemo, useState } from "react";
import type { DataOverview } from "@/lib/api/data";
import { ago } from "./status";

/** How much data there is per source, region and year, and the named gaps with their numbers. */
export function CoverageView({ data }: { data: DataOverview }) {
  const cov = data.coverage;
  const tables = useMemo(() => [...new Set((cov?.rows ?? []).map((r) => r.table))], [cov]);
  const [table, setTable] = useState("notices");
  const shown = tables.includes(table) ? table : tables[0];
  const grid = useMemo(() => {
    const rows = (cov?.rows ?? []).filter((r) => r.table === shown && r.year != null);
    const years = [...new Set(rows.map((r) => r.year as number))].sort((a, b) => a - b);
    const regions = [...new Set(rows.map((r) => r.region))].sort();
    const val = new Map(rows.map((r) => [`${r.region}|${r.year}`, r.value]));
    const max = Math.max(...rows.map((r) => r.value), 1);
    return { years, regions, val, max };
  }, [cov, shown]);

  if (!cov) return <p className="text-sm text-ink-muted">No coverage report available: it is built by the refresh (step &quot;coverage report&quot;) or `python -m procintel.datamodel.coverage`.</p>;
  const langs = Object.entries(cov.langs);
  const versions = Object.entries(data.versions);
  const stats: [string, string, string][] = [
    ["Known gaps", String(cov.gaps.length), `Measured ${ago(cov.builtAt)}`],
    ["Languages", langs.map(([l, n]) => `${l.toUpperCase()} ${n}`).join(" · ") || "Not measured", "Document languages"],
    ["Kept versions", versions.map(([, v]) => v.versions).reduce((x, y) => x + y, 0).toLocaleString(), versions.map(([t, v]) => `${t} ${v.versions}`).join(" · ") || "None yet"],
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stats.map(([k, v, sub]) => (
          <div key={k} className="rounded-xl border border-line bg-surface p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{k}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{v}</p>
            <p className="mt-0.5 truncate text-xs text-ink-muted" title={sub}>{sub}</p>
          </div>
        ))}
      </div>

      <section className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-base font-semibold">Known gaps</h2>
        <p className="mt-0.5 text-sm text-ink-muted">Computed from the data. Answers should state these gaps.</p>
        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {cov.gaps.map((g) => (
            <article key={g.gap} className="rounded-lg border border-line border-l-4 border-l-brand-bright bg-surface p-4 text-sm">
              <h3 className="font-semibold">{g.gap}</h3>
              <p className="font-mono text-[11px] text-ink-muted">{g.source}</p>
              <p className="mt-2 text-ink-muted">{g.meaning}</p>
              <dl className="mt-3 flex flex-wrap gap-1.5">
                {Object.entries(g.numbers).map(([k, v]) => (
                  <div key={k} className="rounded-md bg-subtle px-2 py-1 text-xs"><dt className="inline text-ink-muted">{k} </dt><dd className="inline font-semibold tabular-nums">{String(v)}</dd></div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Rows per region and year</h2>
            <p className="mt-0.5 text-sm text-ink-muted">Darker means more rows.</p>
          </div>
          <div role="tablist" aria-label="Table" className="inline-flex flex-wrap gap-1 rounded-lg bg-subtle p-1">
            {tables.map((t) => (
              <button key={t} role="tab" aria-selected={t === shown} onClick={() => setTable(t)}
                className={`min-h-8 rounded-md px-3 text-xs font-semibold ${t === shown ? "bg-surface text-brand-strong shadow-sm" : "text-ink-muted hover:text-foreground"}`}>{t}</button>
            ))}
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-xs">
            <thead>
              <tr><th className="sticky left-0 bg-surface pr-3 text-left font-semibold text-ink-muted">Region</th>{grid.years.map((y) => <th key={y} className="px-1 text-center font-semibold text-ink-muted">{y}</th>)}</tr>
            </thead>
            <tbody>
              {grid.regions.map((r) => (
                <tr key={r}>
                  <th className="sticky left-0 whitespace-nowrap bg-surface pr-3 text-left font-medium">{r}</th>
                  {grid.years.map((y) => {
                    const v = grid.val.get(`${r}|${y}`);
                    const f = v ? v / grid.max : 0;
                    return (
                      <td key={y} title={v ? `${r}, ${y}: ${v}` : "No rows"}
                        className={`h-8 min-w-11 rounded text-center tabular-nums ${f > 0.55 ? "text-white" : ""}`}
                        style={v ? { background: `color-mix(in oklab, var(--brand) ${Math.round(10 + f * 85)}%, var(--surface))` } : { background: "var(--subtle)" }}>
                        {v ?? ""}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex items-center gap-2 text-xs text-ink-muted">
          Fewer <span className="h-2 w-28 rounded-full" style={{ background: "linear-gradient(to right, color-mix(in oklab, var(--brand) 10%, var(--surface)), var(--brand))" }} /> More
        </div>
      </section>
    </div>
  );
}
