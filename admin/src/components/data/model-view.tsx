"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Background, ControlButton, Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Maximize2, Minimize2 } from "lucide-react";
import { dataApi, type DataModel, type ModelReference, type ModelTable } from "@/lib/api/data";
import { cn } from "@/lib/utils";
import { useAppTheme, useFullScreen, useSavedLayout } from "./diagram";
import { PopupCanvas } from "./node-popup";
import { ProblemNote } from "@/components/ui/empty-state";

const LAYOUT_KEY = "procintel.dataModelLayout.v2";   // v2: the wider spacing (an older saved layout would keep the cards close)
const REFRESH_MS = 30000;   // row and orphan counts change only when data comes in
const TOPICS = ["country", "projects", "procurement", "documents", "passages", "checks"];   // left to right
const COL_W = 340;     // between columns: about 100 px between cards, enough to follow a line, small enough to read the cards
const GAP = 56;        // between cards in a column

// one colour per kind of table (docs/data/data-model.md), drawn as the card's left edge and its label
const KIND_STYLE: Record<string, { edge: string; text: string; label: string }> = {
  observation: { edge: "border-l-brand-2", text: "text-brand-2", label: "observation" },
  entity: { edge: "border-l-brand-bright", text: "text-brand-bright", label: "entity" },
  link: { edge: "border-l-risk-medium", text: "text-risk-medium", label: "link" },
  evidence: { edge: "border-l-risk-low", text: "text-risk-low", label: "evidence" },
  derived: { edge: "border-l-kind-derived", text: "text-kind-derived", label: "derived" },
};
const kindOf = (k: string) => KIND_STYLE[k] ?? KIND_STYLE.derived;

type TableData = { t: ModelTable; refs: ModelReference[] };

function TableNode({ data, selected }: NodeProps<Node<TableData>>) {
  const { t, refs } = data;
  const k = kindOf(t.kind);
  return (
    <div className={cn("w-[240px] rounded-lg border border-l-4 border-line bg-surface px-3 py-2 text-left shadow-sm", k.edge,
                       selected && "ring-2 ring-brand-2", !t.present && "border-dashed opacity-70")}>
      <Handle type="target" position={Position.Left} className="!size-1.5 !border-0 !bg-line" />
      <div className="flex items-baseline gap-2">
        <span className="truncate font-mono text-xs font-semibold">{t.name}</span>
        <span className={cn("ml-auto text-[10px] uppercase tracking-wide", k.text)}>{k.label}</span>
      </div>
      <p className="text-[10px] text-ink-muted">
        {t.present ? `${(t.rows ?? 0).toLocaleString()} rows` : "missing"} · {Object.keys(t.columns).length} columns
      </p>
      <ul className="mt-1 space-y-0.5 font-mono text-[10px]">
        {t.key.map((c) => <li key={`k-${c}`}><span className="text-risk-medium">key</span> {c}</li>)}
        {refs.map((r) => (
          <li key={`r-${r.column}`} className={cn(r.orphans ? "text-risk-high" : "text-ink-muted")}>
            {r.column} → {r.to}{r.orphans ? ` (${r.orphans.toLocaleString()} orphans)` : ""}
          </li>
        ))}
      </ul>
      <Handle type="source" position={Position.Right} className="!size-1.5 !border-0 !bg-line" />
    </div>
  );
}

function TopicNode({ data }: NodeProps<Node<{ label: string }>>) {
  return <div className="w-[240px] text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{data.label}</div>;
}

const NODE_TYPES = { table: TableNode, topic: TopicNode };

/** The current data model as a diagram: every table the backend serves (from the serving contract), coloured by its
 * kind, with its key, row count and references; a line per reference, red where rows point at nothing (orphans).
 * Click a table for its columns, what builds it and what it becomes in the target model. Cards can be dragged. */
export function ModelView() {
  const [model, setModel] = useState<DataModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useFullScreen();
  const theme = useAppTheme();
  const load = useCallback(() => dataApi.model().then((m) => { setModel(m); setError(null); }).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load]);

  const [find, setFind] = useState("");
  const needle = find.trim().toLowerCase();
  const { nodes, edges } = useMemo(() => {
    if (!model) return { nodes: [] as Node[], edges: [] as Edge[] };
    const refsFrom = new Map<string, ModelReference[]>();
    model.references.forEach((r) => refsFrom.set(r.from, [...(refsFrom.get(r.from) ?? []), r]));
    const topics = [...TOPICS, ...[...new Set(model.tables.map((t) => t.topic))].filter((t) => !TOPICS.includes(t))];
    const nodes: Node[] = [];
    let col = -1;
    const shown = (t: ModelTable) => !needle || t.name.toLowerCase().includes(needle);   // a search hides the other tables and the rest close up
    topics.forEach((topic) => {
      const tables = model.tables.filter((t) => t.topic === topic && shown(t));
      if (!tables.length) return;
      col += 1;
      nodes.push({ id: `topic:${topic}`, type: "topic", position: { x: col * COL_W, y: -28 }, data: { label: topic },
                   selectable: false, draggable: false });
      let y = 0;
      for (const t of tables) {
        const refs = refsFrom.get(t.name) ?? [];
        nodes.push({ id: t.name, type: "table", position: { x: col * COL_W, y }, data: { t, refs },
                     sourcePosition: Position.Right, targetPosition: Position.Left });
        y += 62 + 14 * (t.key.length + refs.length) + GAP;   // the card's height grows with its lines
      }
    });
    const names = new Set(model.tables.filter(shown).map((t) => t.name));
    const edges: Edge[] = model.references.filter((r) => names.has(r.from) && names.has(r.to)).map((r, i) => {
      const bad = !!r.orphans;
      const color = bad ? "var(--risk-high)" : "var(--ink-muted)";
      return {
        id: `ref${i}`, source: r.from, target: r.to, type: "smoothstep",
        label: bad ? `${r.column} · ${r.orphans!.toLocaleString()} orphans` : r.column,
        style: { stroke: color, strokeWidth: bad ? 1.6 : 1, opacity: bad ? 1 : 0.6 },
        labelStyle: { fontSize: 9, fill: bad ? "var(--risk-high)" : "var(--ink-muted)" }, labelBgStyle: { fill: "var(--surface)" },
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 12, height: 12 },
      };
    });
    return { nodes, edges };
  }, [model, needle]);
  const layout = useSavedLayout(LAYOUT_KEY, nodes);

  if (error && !model) return <ProblemNote message={error} />;
  if (!model) return <p className="text-sm text-ink-muted">Loading the data model…</p>;
  const totalOrphans = model.references.reduce((a, r) => a + (r.orphans ?? 0), 0);

  return (
    <div className={full ? "fixed inset-0 z-50 flex flex-col gap-3 bg-surface p-4" : "space-y-3"}>
      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
        {Object.entries(KIND_STYLE).map(([k, s]) => (
          <span key={k} className="flex items-center gap-1.5" title={model.kinds[k]}>
            <span className={cn("h-3 w-1 rounded-sm border-l-4", s.edge)} aria-hidden />{s.label}
          </span>
        ))}
        <span>· {model.tables.length} tables, {model.references.length} references
          {totalOrphans > 0 && <span className="text-risk-high"> · {totalOrphans.toLocaleString()} orphan rows</span>}</span>
        {layout.hasMoved && (
          <button type="button" onClick={layout.reset} className="rounded-md border border-line px-2 py-0.5 hover:bg-subtle">Reset layout</button>
        )}
        <span className="ml-auto">contract {model.version} · measured on {model.source}</span>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
        <label className="flex min-w-52 max-w-sm flex-1 items-center gap-2 rounded-md border border-field-line/60 bg-surface px-3 text-sm text-foreground focus-within:border-brand">
          <span className="sr-only">Find a table</span>
          <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a table" className="min-h-10 w-full bg-transparent outline-none" />
        </label>
        {needle && <button type="button" className="font-semibold text-brand hover:underline" onClick={() => setFind("")}>Clear · showing {nodes.filter((n) => n.type === "table").length} of {model.tables.length}</button>}
        <span>Colour indicates table type; red lines mark references to missing rows. Hover for detail, select to keep open, drag to rearrange.</span>
      </div>
      <PopupCanvas className={cn("relative min-w-0 overflow-hidden rounded-xl border border-line bg-subtle", full ? "min-h-0 flex-1" : "h-[max(560px,calc(100dvh-14rem))]")} content={(id) => { const t = model.tables.find((x) => x.name === id); return t ? { title: <span className="font-mono">{t.name}</span>, body: <TableDetail t={t} model={model} /> } : null; }}>
        {(pop) => (
        <ReactFlow key={`${full ? "full" : "inline"}:${needle}`} nodes={layout.nodes} edges={edges} onNodesChange={layout.onNodesChange}
          nodeTypes={NODE_TYPES} fitView fitViewOptions={{ padding: 0.06 }} colorMode={theme} nodesConnectable={false} nodesDraggable minZoom={0.15}
          onNodeMouseEnter={(e, n) => { if (n.type === "table") pop.onNodeMouseEnter(e, n); }} onNodeMouseLeave={pop.onNodeMouseLeave}
          onNodeClick={(e, n) => { if (n.type === "table") pop.onNodeClick(e, n); }} onPaneClick={pop.onPaneClick} onNodeDragStart={pop.onNodeDragStart}>
          <Background gap={24} size={1} />
          <Controls showInteractive={false} showFitView={false}>
            <ControlButton onClick={() => setFull(!full)} title={full ? "Close full screen (Esc)" : "Full screen"}
                           aria-label={full ? "Close full screen" : "Show the diagram full screen"}>
              {full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
            </ControlButton>
          </Controls>
        </ReactFlow>
        )}
      </PopupCanvas>
    </div>
  );
}

function TableDetail({ t, model }: { t: ModelTable; model: DataModel }) {
  const out = model.references.filter((r) => r.from === t.name);
  const into = model.references.filter((r) => r.to === t.name);
  const k = kindOf(t.kind);
  return (
    <div className="space-y-3">
      <p>{t.description}</p>
      <dl className="space-y-1">
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2"><dt className="text-ink-muted">Kind</dt>
          <dd><span className={k.text}>{k.label}</span>: {model.kinds[t.kind] ?? ""}</dd></div>
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2"><dt className="text-ink-muted">Becomes</dt><dd>{t.target || "not mapped"}</dd></div>
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2"><dt className="text-ink-muted">Built by</dt><dd className="font-mono break-all">{t.builtBy}</dd></div>
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2"><dt className="text-ink-muted">Rows</dt><dd>{t.present ? (t.rows ?? 0).toLocaleString() : "table missing"}</dd></div>
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2"><dt className="text-ink-muted">Key</dt><dd className="font-mono">{t.key.join(", ")}</dd></div>
      </dl>
      {out.length > 0 && <RefList title="Points to" refs={out} side="to" />}
      {into.length > 0 && <RefList title="Pointed at by" refs={into} side="from" />}
      <div>
        <p className="mb-1 font-semibold">Columns ({Object.keys(t.columns).length})</p>
        <table className="w-full font-mono text-[11px]">
          <tbody>
            {Object.entries(t.columns).map(([c, ty]) => (
              <tr key={c} className="border-t border-line"><td className="py-0.5 pr-2">{c}{t.key.includes(c) && <span className="text-risk-medium"> key</span>}</td>
                <td className="py-0.5 text-ink-muted">{ty}</td></tr>
            ))}
          </tbody>
        </table>
        {t.standardColumns.length > 0 && (
          <p className="mt-1 text-ink-muted">Plus the standard columns on every row: {t.standardColumns.join(", ")}.</p>
        )}
      </div>
    </div>
  );
}

function RefList({ title, refs, side }: { title: string; refs: ModelReference[]; side: "to" | "from" }) {
  return (
    <div>
      <p className="mb-1 font-semibold">{title}</p>
      <ul className="space-y-1">
        {refs.map((r) => (
          <li key={`${r.from}.${r.column}`}>
            <span className="font-mono">{side === "to" ? `${r.column} → ${r.to}.${r.toColumn}` : `${r.from}.${r.column}`}</span>
            <span className={cn("ml-1", r.orphans ? "text-risk-high" : "text-ink-muted")}>
              {r.rowsSet == null ? "" : r.orphans ? `${r.orphans.toLocaleString()} of ${r.rowsSet.toLocaleString()} point at nothing` : `${r.rowsSet.toLocaleString()} rows, all found`}
            </span>
            {r.note && <p className="text-ink-muted">{r.note}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
