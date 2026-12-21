import type { EvalRun } from "@/lib/api/types";
import { localTime, MEASURES, pct } from "./measures";

/** Every run, newest first: the chart's numbers as text, plus time per answer and what changed before the run. */
export function RunsTable({ runs }: { runs: EvalRun[] }) {
  return (
    <div className="max-h-[28rem] overflow-auto">
      <table className="w-full text-left text-[13px]">
        <thead className="sticky top-0 bg-subtle text-xs font-semibold text-ink-muted">
          <tr>
            <th className="px-4 py-2 font-medium">Run</th>
            {MEASURES.map((m) => <th key={m.key} className="px-3 py-2 font-medium">{m.label}</th>)}
            <th className="px-3 py-2 font-medium">Median s / answer</th>
            <th className="px-4 py-2 font-medium">Changes before it</th>
          </tr>
        </thead>
        <tbody>
          {[...runs].reverse().map((r, i) => (
            <tr key={`${r.time}-${i}`} className="border-t border-line align-top">
              <td className="px-4 py-2.5 whitespace-nowrap">{localTime(r.time)}</td>
              {MEASURES.map((m) => <td key={m.key} className="px-3 py-2.5 tabular-nums">{pct(m.value(r))}</td>)}
              <td className="px-3 py-2.5 tabular-nums">{r.median_seconds ?? "–"}</td>
              <td className="px-4 py-2.5 text-ink-muted">
                {(r.changesBefore ?? []).map((c) => `${c.what} (${c.detail})`).join("; ") || (r.note ?? "")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
