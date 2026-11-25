"use client";

import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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

  if (!cov) return <p className="text-sm text-ink-muted">No coverage report yet: it is built by the refresh (step &quot;coverage report&quot;) or `python -m procintel.datamodel.coverage`.</p>;
  return (
    <div className="space-y-6">
      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-sm">Known gaps ({cov.gaps.length})</CardTitle>
          <CardDescription className="text-xs">Measured {ago(cov.builtAt)}. Every number is computed from the data; answers should state these gaps.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 px-4 md:grid-cols-2">
          {cov.gaps.map((g) => (
            <div key={g.gap} className="rounded-lg border border-line p-3 text-xs">
              <p className="font-semibold">{g.gap}</p>
              <p className="text-ink-muted">{g.source}</p>
              <dl className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
                {Object.entries(g.numbers).map(([k, v]) => <div key={k}><dt className="inline text-ink-muted">{k}: </dt><dd className="inline tabular-nums">{String(v)}</dd></div>)}
              </dl>
              <p className="mt-1.5">{g.meaning}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="text-sm">Rows per region and year</CardTitle>
          <CardDescription className="text-xs">
            Languages of the documents: {Object.entries(cov.langs).map(([l, n]) => `${l} ${n}`).join(", ") || "not measured"}.
            Kept versions: {Object.entries(data.versions).map(([t, v]) => `${t} ${v.versions} (since ${ago(v.since)})`).join(", ") || "none yet"}.
          </CardDescription>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {tables.map((t) => (
              <button key={t} onClick={() => setTable(t)}
                className={`rounded-md border px-2 py-1 text-xs ${t === shown ? "border-brand bg-brand-soft" : "border-line text-ink-muted"}`}>{t}</button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="px-4">
          <div className="overflow-x-auto">
            <Table className="text-[11px]">
              <TableHeader>
                <TableRow><TableHead>Region</TableHead>{grid.years.map((y) => <TableHead key={y} className="text-right">{y}</TableHead>)}</TableRow>
              </TableHeader>
              <TableBody>
                {grid.regions.map((r) => (
                  <TableRow key={r}>
                    <TableCell className="whitespace-nowrap font-medium">{r}</TableCell>
                    {grid.years.map((y) => {
                      const v = grid.val.get(`${r}|${y}`);
                      return (
                        <TableCell key={y} className="text-right tabular-nums"
                          style={v ? { background: `color-mix(in oklab, var(--brand-2) ${Math.round(8 + (v / grid.max) * 50)}%, transparent)` } : undefined}>
                          {v ?? ""}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
