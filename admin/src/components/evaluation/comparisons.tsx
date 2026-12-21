"use client";

import { useState } from "react";
import { hasRole, useAuth } from "@/components/auth";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import type { EvalRun, EvaluationResponse, PromptEvalSide, RetrievalScores } from "@/lib/api/types";
import { localTime, MEASURES, pct, ratio } from "./measures";

type Comparisons = EvaluationResponse["comparisons"];

/** Live against an alternative, measure by measure: shadow index builds (build, evaluate, promote, discard), candidate
 * prompt versions (activate) and runs with another model (for reading only). */
export function ComparisonsView({ data, onChanged }: { data: Comparisons; onChanged: () => void }) {
  const [note, setNote] = useState<string | null>(null);
  const { user } = useAuth();
  const admin = hasRole(user?.role, "admin");
  async function act(f: () => Promise<unknown>, done: string) {
    try {
      const r = (await f()) as { note?: string | null } | undefined;
      setNote(r?.note ?? done);
      onChanged();
    } catch (e) {
      setNote((e as Error).message);
    }
  }
  const idle = data.shadowKinds.filter((k) => !data.shadows.some((s) => s.name === k.name && s.status !== "discarded"));
  return (
    <div className="space-y-4">
      {note && <p role="status" className="rounded-lg bg-subtle p-3 text-xs">{note}</p>}
      {data.shadows.filter((s) => s.status !== "discarded").map((s) => (
        <Card key={s.name} title={`Shadow index: ${s.label}`} status={s.status} verdict={s.metrics ? verdict([
          ["p5", s.metrics.live.hybrid_p5, s.metrics.shadow.hybrid_p5], ["r10", s.metrics.live.hybrid_r10, s.metrics.shadow.hybrid_r10],
          ["b5", s.metrics.live.bm25_p5, s.metrics.shadow.bm25_p5], ["b10", s.metrics.live.bm25_r10, s.metrics.shadow.bm25_r10]]) : null}>
          {s.note && <p className="mb-2 text-xs text-ink-muted">{s.note}</p>}
          {s.metrics ? (
            <Side rows={[
              ["Search precision (top 5)", s.metrics.live.hybrid_p5, s.metrics.shadow.hybrid_p5],
              ["Search recall (top 10)", s.metrics.live.hybrid_r10, s.metrics.shadow.hybrid_r10],
              ["Keyword precision (top 5)", s.metrics.live.bm25_p5, s.metrics.shadow.bm25_p5],
              ["Keyword recall (top 10)", s.metrics.live.bm25_r10, s.metrics.shadow.bm25_r10],
            ]} left="live" right="shadow" footer={`${(s.metrics.live as RetrievalScores).questions} questions · passages ${s.metrics.passages.live} → ${s.metrics.passages.shadow}`} />
          ) : <p className="text-xs text-ink-muted">Not yet evaluated.</p>}
          <div className="mt-2 flex gap-2 text-xs">
            {s.status === "built" && <Btn onClick={() => act(() => api.shadowAction(s.name, "evaluate"), "Evaluation queued.")}>Evaluate</Btn>}
            {s.status === "evaluated" && <Btn primary onClick={() => act(() => api.shadowAction(s.name, "promote"), "Promotion queued.")}>Promote</Btn>}
            {s.status !== "promoted" && <Btn onClick={() => act(() => api.shadowAction(s.name, "discard"), "Discarded.")}>Discard</Btn>}
          </div>
        </Card>
      ))}
      {admin && idle.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-field-line/50 bg-surface p-4 text-sm">
          <span className="font-semibold">Shadow builds available</span>
          {idle.map((k) => (
            <button key={k.name} className="min-h-9 rounded-md border border-brand px-3 text-xs font-semibold text-brand hover:bg-brand-soft" onClick={() => act(() => api.shadowAction(k.name, "build"), "Build queued (background).")}>
              Build {k.label.toLowerCase()}
            </button>
          ))}
        </div>
      )}
      {data.prompts.map((p) => (
        <Card key={`${p.name}:${p.version}`} title={`Prompt: ${p.label}, v${p.version}`} status={p.note ?? "candidate"} verdict={verdict(sides(p.evaluation.active, p.evaluation.candidate))}>
          <Side rows={sides(p.evaluation.active, p.evaluation.candidate)} left={`active v${p.evaluation.versions.active}`} right={`v${p.version}`} />
          <div className="mt-2 text-xs">
            <Btn primary onClick={() => act(() => api.activatePrompt(p.name, p.version), `Version ${p.version} is active.`)}>Activate v{p.version}</Btn>
          </div>
        </Card>
      ))}
      {data.models.map((m) => {
        const rows = MEASURES.map((x) => [x.label, m.live ? x.value(m.live) : null, x.value(m.run)] as Row);
        return (
        <Card key={m.name} title={`Another model: ${m.name}`} status={`run ${localTime(m.run.time)}`} verdict={verdict(rows)}>
          <Side rows={rows}
            left={m.live ? `live (${localTime(m.live.time)})` : "live"} right={m.name} footer={medians(m.live, m.run)} />
          <p className="mt-2 text-xs text-ink-muted">For reference only. To change the live model, use Settings.</p>
        </Card>
        );
      })}
      {data.shadows.length + data.prompts.length + data.models.length === 0 && <p className="text-sm text-ink-muted">No comparisons available.</p>}
    </div>
  );
}

type Row = [string, number | null | undefined, number | null | undefined];

function sides(a: PromptEvalSide, b: PromptEvalSide): Row[] {
  return [
    ["Answerable questions answered", ratio(a.answered, a.answerable), ratio(b.answered, b.answerable)],
    ["Sentences supported", ratio(a.supported_sentences, a.sentences), ratio(b.supported_sentences, b.sentences)],
    ["Trap questions refused", ratio(a.refused_traps, a.traps), ratio(b.refused_traps, b.traps)],
  ];
}

function medians(a: EvalRun | null, b: EvalRun): string {
  return `median seconds per answer: ${a?.median_seconds ?? "–"} → ${b.median_seconds ?? "–"}`;
}

/** Better, worse, mixed or the same: the overall reading of a comparison's rows. */
function verdict(rows: Row[]): { text: string; cls: string } | null {
  if (!rows.some(([, a, b]) => a != null && b != null)) return null;
  const ds = rows.map(([, a, b]) => (a != null && b != null ? b - a : null)).filter((d): d is number => d != null && Math.abs(d) >= 0.005);
  const up = ds.filter((d) => d > 0).length, down = ds.filter((d) => d < 0).length;
  if (!up && !down) return { text: "No difference", cls: "bg-subtle text-ink-muted" };
  if (up && down) return { text: "Mixed result", cls: "bg-risk-medium/10 text-risk-medium" };
  return up ? { text: "Better", cls: "bg-risk-low/10 text-risk-low" } : { text: "Worse", cls: "bg-risk-high/10 text-risk-high" };
}

function Side({ rows, left, right, footer }: { rows: Row[]; left: string; right: string; footer?: string }) {
  return (
    <table className="w-full text-left text-[13px]">
      <thead className="bg-subtle text-xs font-semibold text-ink-muted"><tr><th className="px-3 py-2.5">Measure</th><th className="px-3 py-2.5">{left}</th><th className="px-3 py-2.5">{right}</th><th className="px-3 py-2.5">Change</th></tr></thead>
      <tbody>
        {rows.map(([label, a, b]) => {
          const d = a != null && b != null ? b - a : null;
          return (
            <tr key={label} className="border-t border-line">
              <td className="px-3 py-2.5">{label}</td>
              <td className="px-3 py-2 tabular-nums">{pct(a)}</td>
              <td className="px-3 py-2 tabular-nums">{pct(b)}</td>
              <td className="px-3 py-2.5">
                {d == null ? "–" : Math.abs(d) < 0.005
                  ? <span className="rounded-full bg-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-muted">Same</span>
                  : <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${d > 0 ? "bg-risk-low/10 text-risk-low" : "bg-risk-high/10 text-risk-high"}`}>{d > 0 ? "▲ +" : "▼ "}{Math.round(d * 100)} pts</span>}
              </td>
            </tr>
          );
        })}
      </tbody>
      {footer && <tfoot><tr><td colSpan={4} className="pt-1 text-ink-muted">{footer}</td></tr></tfoot>}
    </table>
  );
}

function Card({ title, status, verdict: v, children }: { title: string; status: string; verdict?: { text: string; cls: string } | null; children: React.ReactNode }) {
  return (
    <article className="overflow-hidden rounded-xl border border-line bg-surface p-5 text-sm">
      <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-base font-semibold">{title}</h3>
        <span className="text-xs text-ink-muted">{status}</span>
        {v && <span className={`ml-auto rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${v.cls}`}>{v.text}</span>}
      </header>
      {children}
    </article>
  );
}

/** An action button: admins only. */
function Btn({ onClick, primary, children }: { onClick: () => void; primary?: boolean; children: React.ReactNode }) {
  const { user } = useAuth();
  if (!hasRole(user?.role, "admin")) return null;
  return primary
    ? <Button size="sm" className="min-h-9 px-4 font-semibold" onClick={onClick}>{children}</Button>
    : <Button variant="outline" size="sm" className="min-h-9 border-brand px-4 font-semibold text-brand hover:bg-brand-soft" onClick={onClick}>{children}</Button>;
}
