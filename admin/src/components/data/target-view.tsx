"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Background, ControlButton, Controls, Handle, MarkerType, Position, ReactFlow, type Connection, type Edge, type Node, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dataApi, type TargetArchitecture, type TargetEdge, type TargetNode } from "@/lib/api/data";
import { cn } from "@/lib/utils";
import { useAppTheme, useFullScreen, useSavedLayout } from "./diagram";
import { ArrowForm, CardForm, newId } from "./target-editor";
import { PopupCanvas } from "./node-popup";
import { ProblemNote } from "@/components/ui/empty-state";

const LAYOUT_KEY = "procintel.dataTargetLayout.v2";
const COL_W = 250;
const ROW_H = 92;
const BAND_GAP = 90;
const GRID_COLS = 5;   // parts per row in a filtered view

// one look per status: have (exists today), partial (some of it), missing (not built)
const STATUS: Record<string, { card: string; dot: string; text: string; label: string }> = {
  have: { card: "border-risk-low", dot: "bg-risk-low", text: "text-risk-low", label: "have" },
  partial: { card: "border-risk-medium", dot: "bg-risk-medium", text: "text-risk-medium", label: "partial" },
  missing: { card: "border-line border-dashed", dot: "bg-line", text: "text-ink-muted", label: "missing" },
};

type PartData = { n: TargetNode; editing: boolean; layer?: string };
type Draft = { nodes: TargetNode[]; edges: TargetEdge[]; version: string };
type Picked = { kind: "node" | "edge"; id: string } | null;

function PartNode({ data, selected }: NodeProps<Node<PartData>>) {
  const { n, editing } = data;
  const s = STATUS[n.status] ?? STATUS.missing;
  const handle = cn("!border-0 !bg-line", editing ? "!size-3 !bg-brand-2" : "!size-1.5");
  return (
    <div className={cn("w-[210px] rounded-lg border-2 bg-surface px-3 py-2 text-left shadow-sm", s.card,
                       n.status === "missing" && "opacity-80", selected && "ring-2 ring-brand-2")}>
      <Handle type="target" position={Position.Left} className={handle} />
      <div className="flex items-center gap-1.5">
        <span className={cn("size-2 shrink-0 rounded-full", s.dot)} aria-hidden />
        <span className="truncate text-xs font-semibold">{n.label || "(no name)"}</span>
        <span className={cn("ml-auto text-[10px]", s.text)}>{n.paused ? "paused" : s.label}</span>
      </div>
      {data.layer && <p className="mt-0.5 truncate text-[10px] font-semibold uppercase tracking-wide text-ink-muted">{data.layer}</p>}
      <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-ink-muted">{n.detail || n.today}</p>
      <Handle type="source" position={Position.Right} className={handle} />
    </div>
  );
}

function LayerHead({ data }: NodeProps<Node<{ label: string }>>) {
  return <div className="w-[210px] text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{data.label}</div>;
}

const NODE_TYPES = { part: PartNode, head: LayerHead };
const edgeId = (e: TargetEdge) => `${e.from}->${e.to}`;
const strip = (n: TargetNode) => ({ id: n.id, layer: n.layer, label: n.label, status: n.status, detail: n.detail,
                                    today: n.today, missing: n.missing, items: n.items, doc: n.doc });

/** Positions: layers as columns left to right; a layer marked band (feedback, governance) as a row underneath. */
function layout(data: TargetArchitecture, nodes: TargetNode[], editing: boolean, grid = false): Node[] {
  const out: Node[] = [];
  if (grid) {   // a filtered view: the matching parts in a tight grid, each naming its layer, large enough to read
    const label = (id: string) => data.layers.find((l) => l.id === id)?.label ?? id;
    nodes.forEach((n, i) => out.push({ id: n.id, type: "part", position: { x: (i % GRID_COLS) * COL_W, y: Math.floor(i / GRID_COLS) * (ROW_H + 18) },
                                       data: { n, editing, layer: label(n.layer) } }));
    return out;
  }
  const columns = data.layers.filter((l) => !l.band);
  let bottom = 0;
  let col = 0;
  columns.forEach((layer) => {
    const mine = nodes.filter((n) => n.layer === layer.id);
    if (!mine.length && !editing && nodes.length !== data.nodes.length) return;   // a filter hides a layer with nothing to show, and the rest close up
    out.push({ id: `head:${layer.id}`, type: "head", position: { x: col * COL_W, y: -30 }, data: { label: layer.label },
               selectable: false, draggable: false });
    mine.forEach((n, i) => {
      out.push({ id: n.id, type: "part", position: { x: col * COL_W, y: i * ROW_H }, data: { n, editing } });
      bottom = Math.max(bottom, (i + 1) * ROW_H);
    });
    col += 1;
  });
  let y = bottom + BAND_GAP;
  const perRow = Math.max(columns.length, 4);
  data.layers.filter((l) => l.band).forEach((layer) => {
    out.push({ id: `head:${layer.id}`, type: "head", position: { x: 0, y: y - 30 }, data: { label: layer.label },
               selectable: false, draggable: false });
    const parts = nodes.filter((n) => n.layer === layer.id);
    parts.forEach((n, i) => {
      out.push({ id: n.id, type: "part", position: { x: (i % perRow) * COL_W, y: y + Math.floor(i / perRow) * ROW_H },
                 data: { n, editing } });
    });
    y += Math.max(1, Math.ceil(parts.length / perRow)) * ROW_H + BAND_GAP;
  });
  return out;
}

function errorText(e: unknown): string {
  const msg = (e as Error).message ?? String(e);
  const m = msg.match(/\{"error":\s*"(.*)"\}/);
  return m ? m[1].replace(/\\"/g, '"') : msg;
}

/** PRISM at the end state: every part from the sources to where people use it, with the feedback loop and governance
 * underneath, each showing what exists today and what is missing (docs/data/target-architecture.yaml). An admin can
 * switch to edit mode: add cards, draw arrows between them, change or delete either, then save the file. */
export function TargetView() {
  const [data, setData] = useState<TargetArchitecture | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "have" | "partial" | "missing">("all");
  const [layerFilter, setLayerFilter] = useState("all");
  const [find, setFind] = useState("");
  const [full, setFull] = useFullScreen();
  const theme = useAppTheme();
  const editing = draft !== null;
  const load = useCallback(() => dataApi.target().then((d) => { setData(d); setError(null); }).catch((e) => setError(errorText(e))), []);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(() => { if (!document.hidden) load(); }, 30000);   // the intake switch can change
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load]);

  const shownNodes = useMemo(() => draft?.nodes ?? data?.nodes ?? [], [draft, data]);
  const shownEdges = useMemo(() => draft?.edges ?? data?.edges ?? [], [draft, data]);
  const dirty = !!draft && !!data && JSON.stringify({ n: draft.nodes.map(strip), e: draft.edges })
    !== JSON.stringify({ n: data.nodes.map(strip), e: data.edges });
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const needle = find.trim().toLowerCase();
  const filtering = statusFilter !== "all" || layerFilter !== "all" || needle !== "";
  const grid = filtering && !editing;   // filtered: a grid of the matches instead of the whole map
  const visibleNodes = useMemo(() => (editing || !filtering ? shownNodes : shownNodes.filter((n) =>
    (statusFilter === "all" || n.status === statusFilter) && (layerFilter === "all" || n.layer === layerFilter) &&
    (!needle || `${n.label} ${n.detail} ${n.today}`.toLowerCase().includes(needle)))), [shownNodes, editing, filtering, statusFilter, layerFilter, needle]);
  const { nodes, edges } = useMemo(() => {
    if (!data) return { nodes: [] as Node[], edges: [] as Edge[] };
    const status = new Map(shownNodes.map((n) => [n.id, n.status]));
    const seen = new Set(visibleNodes.map((n) => n.id));
    const edges: Edge[] = (grid ? [] : shownEdges.filter((e) => seen.has(e.from) && seen.has(e.to))).map((e) => {
      const thin = status.get(e.from) === "missing" || status.get(e.to) === "missing";
      const chosen = picked?.kind === "edge" && picked.id === edgeId(e);
      const color = chosen ? "var(--risk-high)" : thin ? "var(--line)" : "var(--brand-2)";
      return {
        id: edgeId(e), source: e.from, target: e.to, label: e.label || undefined,
        style: { stroke: color, strokeWidth: chosen ? 2.5 : thin ? 1 : 1.4, strokeDasharray: thin ? "5 4" : undefined },
        labelStyle: { fontSize: 9, fill: "var(--ink-muted)" }, labelBgStyle: { fill: "var(--surface)" },
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 12, height: 12 },
        interactionWidth: 16,
      };
    });
    return { nodes: layout(data, visibleNodes, editing, grid), edges };
  }, [data, shownNodes, visibleNodes, shownEdges, editing, picked, grid]);
  const view = useSavedLayout(LAYOUT_KEY, nodes);

  if (error && !data) return <ProblemNote message={error} />;
  if (!data) return <p className="text-sm text-ink-muted">Loading the target architecture…</p>;

  const name = (id: string) => shownNodes.find((x) => x.id === id)?.label ?? id;
  const part = picked?.kind === "node" ? shownNodes.find((n) => n.id === picked.id) ?? null : null;   // the picked card: Add card puts the new one in its column
  const counts = { have: 0, partial: 0, missing: 0 } as Record<string, number>;
  shownNodes.forEach((n) => { counts[n.status] = (counts[n.status] ?? 0) + 1; });

  function startEdit() {
    setDraft({ nodes: data!.nodes.map((n) => ({ ...n, items: [...n.items] })), edges: data!.edges.map((e) => ({ ...e })), version: data!.version });
    setNote(null);
  }
  function discard() { setDraft(null); setPicked(null); setNote(null); }
  function patch(f: (d: Draft) => Draft) { setDraft((d) => (d ? f(d) : d)); }
  function addCard() {
    const layer = (part?.layer ?? data!.layers[0].id);
    const id = newId("new card", new Set(shownNodes.map((n) => n.id)));
    patch((d) => ({ ...d, nodes: [...d.nodes, { id, layer, label: "New card", status: "missing", detail: "", today: "", missing: "",
                                                 items: [], doc: null, paused: false }] }));
    setPicked({ kind: "node", id });
  }
  function connect(c: Connection) {
    if (!editing || !c.source || !c.target || c.source === c.target) return;
    if (shownEdges.some((e) => e.from === c.source && e.to === c.target)) { setNote("That arrow is already there."); return; }
    const e = { from: c.source, to: c.target, label: "" };
    patch((d) => ({ ...d, edges: [...d.edges, e] }));
    setPicked({ kind: "edge", id: edgeId(e) });
  }
  async function save() {
    if (!draft) return;
    setSaving(true);
    setNote(null);
    try {
      const out = await dataApi.saveTarget({ version: draft.version, nodes: draft.nodes.map(strip), edges: draft.edges });
      setData(out);
      setDraft(null);
      setNote(`Saved to ${out.file}.`);
    } catch (e) {
      setNote(`Not saved: ${errorText(e)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={full ? "fixed inset-0 z-50 flex flex-col gap-3 bg-surface p-4" : "space-y-3"}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {([["have", "Built", "text-risk-low"], ["partial", "Partial", "text-risk-medium"], ["missing", "Missing", "text-risk-high"]] as const).map(([s2, label, tone]) => (
          <button key={s2} type="button" aria-pressed={statusFilter === s2} onClick={() => setStatusFilter(statusFilter === s2 ? "all" : s2)}
            className={cn("rounded-xl border bg-surface p-4 text-left transition-colors hover:bg-subtle", statusFilter === s2 ? "border-brand ring-2 ring-brand/20" : "border-line")}>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
            <p className={cn("mt-1 text-3xl font-semibold tabular-nums", tone)}>{counts[s2] ?? 0}</p>
            <p className="mt-0.5 text-xs text-ink-muted">of {shownNodes.length} parts{statusFilter === s2 ? " · select again to clear" : ""}</p>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3 text-sm">
        <label className="flex items-center gap-2"><span className="font-semibold">Layer</span>
          <select className="min-h-10 rounded-md border border-field-line/60 bg-surface px-3 text-sm" value={layerFilter} onChange={(e) => setLayerFilter(e.target.value)}>
            <option value="all">All layers</option>
            {data.layers.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select></label>
        <label className="flex min-w-52 flex-1 items-center gap-2 rounded-md border border-field-line/60 bg-surface px-3 text-sm focus-within:border-brand">
          <span className="sr-only">Find a part</span>
          <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a part" className="min-h-10 w-full bg-transparent outline-none" />
        </label>
        {filtering && <button type="button" className="text-xs font-semibold text-brand hover:underline"
          onClick={() => { setStatusFilter("all"); setLayerFilter("all"); setFind(""); }}>Clear filters · showing {visibleNodes.length} of {shownNodes.length}</button>}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
        <span>Built: we have it today. Partial: some of it. Missing: not built.{grid ? " The filtered view lists the matching parts; clear the filter to see how they connect." : ""}</span>
        {view.hasMoved && (
          <button type="button" onClick={view.reset} className="rounded-md border border-line px-2 py-0.5 hover:bg-subtle">Reset layout</button>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <span className={dirty ? "text-risk-medium" : ""}>{dirty ? "unsaved changes" : "editing: no changes"}</span>
              <Button size="xs" variant="outline" onClick={addCard}>Add card</Button>
              <Button size="xs" variant="outline" onClick={discard} disabled={saving}>Discard</Button>
              <Button size="xs" onClick={save} disabled={!dirty || saving}>{saving ? "Saving…" : "Save"}</Button>
            </>
          ) : (
            <>
              <span>defined in {data.file}</span>
              <Button size="xs" variant="outline" onClick={startEdit}>Edit</Button>
            </>
          )}
        </span>
      </div>
      {note && <p className="text-xs text-ink-muted">{note}</p>}
      {editing && (
        <p className="text-xs text-ink-muted">
          Edit mode: <b>Add card</b> places a new card in the layer of the selected card. Drag from a card&apos;s right
          handle to another card&apos;s left handle to draw an arrow. Select a card or an arrow to change or delete it.
          No change is written until you select Save.
        </p>
      )}
      <details className="rounded-lg border border-line bg-surface px-3 py-2 text-xs">
        <summary className="cursor-pointer font-medium">{data.about.title ?? "The end state"}: outcomes, stakeholders and how to read the map</summary>
        <div className="mt-3"><About data={data} /></div>
      </details>
      <PopupCanvas className={cn("relative min-w-0 overflow-hidden rounded-xl border border-line bg-subtle", full ? "min-h-0 flex-1" : "h-[max(560px,calc(100dvh-14rem))]")} hover={!editing} content={(id, kind) => {
          if (kind === "node") {
            const part = shownNodes.find((n) => n.id === id);
            if (!part) return null;
            return editing ? {
              title: "Edit card",
              body: <CardForm key={part.id} n={part} data={data} arrows={shownEdges.filter((e) => e.from === part.id || e.to === part.id).length}
                onChange={(n) => patch((d) => ({ ...d, nodes: d.nodes.map((x) => (x.id === n.id ? n : x)) }))}
                onDelete={() => { patch((d) => ({ ...d, nodes: d.nodes.filter((x) => x.id !== part.id),
                                                  edges: d.edges.filter((e) => e.from !== part.id && e.to !== part.id) })); setPicked(null); }} />,
            } : { title: part.label, body: <PartDetail n={part} data={data} /> };
          }
          const arrow = shownEdges.find((e) => edgeId(e) === id);
          if (!arrow) return null;
          return editing ? {
            title: "Edit arrow",
            body: <ArrowForm key={edgeId(arrow)} e={arrow} name={name}
              onChange={(e) => patch((d) => ({ ...d, edges: d.edges.map((x) => (edgeId(x) === edgeId(e) ? e : x)) }))}
              onDelete={() => { patch((d) => ({ ...d, edges: d.edges.filter((x) => edgeId(x) !== edgeId(arrow)) })); setPicked(null); }} />,
          } : { title: "Arrow", body: <p>{name(arrow.from)} → {name(arrow.to)}{arrow.label ? ` (${arrow.label})` : ""}</p> };
        }}>
        {(pop) => (
        <ReactFlow key={`${full ? "full" : "inline"}:${statusFilter}:${layerFilter}:${needle}`} nodes={view.nodes} edges={edges} onNodesChange={view.onNodesChange}
          nodeTypes={NODE_TYPES} fitView fitViewOptions={{ padding: 0.04 }} colorMode={theme} nodesConnectable={editing} nodesDraggable
          onConnect={connect} deleteKeyCode={null} minZoom={0.1}
          onNodeMouseEnter={(e, n) => { if (n.type === "part") pop.onNodeMouseEnter(e, n); }} onNodeMouseLeave={pop.onNodeMouseLeave}
          onNodeClick={(e, n) => { if (n.type === "part") { setPicked({ kind: "node", id: n.id }); pop.onNodeClick(e, n); } }}
          onEdgeClick={(e, ed) => { setPicked({ kind: "edge", id: ed.id }); pop.onEdgeClick(e, ed); }}
          onPaneClick={() => { setPicked(null); pop.close(); }} onNodeDragStart={pop.onNodeDragStart}>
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

function About({ data }: { data: TargetArchitecture }) {
  const a = data.about;
  return (
    <div className="space-y-3">
      {a.summary && <p className="text-ink-muted">{a.summary}</p>}
      <p className="text-ink-muted">
        Green: in place today (not necessarily where the end state positions it). Amber: partly in place. Dashed grey: not built.
        Select a part to see what exists today and what is missing.
      </p>
      {a.outcomes && a.outcomes.length > 0 && (
        <div><p className="mb-1 font-semibold">Business outcomes</p>
          <ul className="list-disc space-y-0.5 pl-4">{a.outcomes.map((o) => <li key={o}>{o}</li>)}</ul></div>
      )}
      {a.stakeholders && <div><p className="mb-1 font-semibold">Stakeholders, by phase</p><p>{a.stakeholders}</p></div>}
      {a.platform && <div><p className="mb-1 font-semibold">Enterprise technology</p><p>{a.platform}</p></div>}
      {data.updated && <p className="text-ink-muted">Last edited by {data.updated.by}, {data.updated.at.replace("T", " ").replace("Z", " UTC")}.</p>}
    </div>
  );
}

function PartDetail({ n, data }: { n: TargetNode; data: TargetArchitecture }) {
  const s = STATUS[n.status] ?? STATUS.missing;
  const layer = data.layers.find((l) => l.id === n.layer)?.label ?? n.layer;
  const label = (id: string) => data.nodes.find((x) => x.id === id)?.label ?? id;
  const from = data.edges.filter((e) => e.to === n.id).map((e) => label(e.from));
  const to = data.edges.filter((e) => e.from === n.id).map((e) => label(e.to));
  return (
    <div className="space-y-3">
      <dl className="space-y-1">
        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2"><dt className="text-ink-muted">Status</dt>
          <dd className={s.text}>{s.label}{n.paused ? " · paused (intake is off)" : ""}</dd></div>
        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2"><dt className="text-ink-muted">Layer</dt><dd>{layer}</dd></div>
      </dl>
      {n.detail && <p>{n.detail}</p>}
      {n.today && <div><p className="font-semibold text-risk-low">Today</p><p>{n.today}</p></div>}
      {n.missing && <div><p className="font-semibold text-risk-medium">Missing for the end state</p><p>{n.missing}</p></div>}
      {n.items.length > 0 && (
        <div><p className="mb-1 font-semibold">Includes</p>
          <ul className="flex flex-wrap gap-1">{n.items.map((i) => <li key={i} className="rounded bg-subtle px-1.5 py-0.5">{i}</li>)}</ul></div>
      )}
      {from.length > 0 && <p><span className="text-ink-muted">Fed by:</span> {from.join(", ")}</p>}
      {to.length > 0 && <p><span className="text-ink-muted">Feeds:</span> {to.join(", ")}</p>}
      {n.doc && <p className="text-ink-muted">Design: <span className="font-mono break-all text-foreground">{n.doc}</span></p>}
    </div>
  );
}
