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

const LAYOUT_KEY = "procintel.dataTargetLayout.v2";
const COL_W = 250;
const ROW_H = 92;
const BAND_GAP = 90;

// one look per status: have (exists today), partial (some of it), missing (not built)
const STATUS: Record<string, { card: string; dot: string; text: string; label: string }> = {
  have: { card: "border-risk-low", dot: "bg-risk-low", text: "text-risk-low", label: "have" },
  partial: { card: "border-risk-medium", dot: "bg-risk-medium", text: "text-risk-medium", label: "partial" },
  missing: { card: "border-line border-dashed", dot: "bg-line", text: "text-ink-muted", label: "missing" },
};

type PartData = { n: TargetNode; editing: boolean };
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
function layout(data: TargetArchitecture, nodes: TargetNode[], editing: boolean): Node[] {
  const out: Node[] = [];
  const columns = data.layers.filter((l) => !l.band);
  let bottom = 0;
  columns.forEach((layer, col) => {
    out.push({ id: `head:${layer.id}`, type: "head", position: { x: col * COL_W, y: -30 }, data: { label: layer.label },
               selectable: false, draggable: false });
    nodes.filter((n) => n.layer === layer.id).forEach((n, i) => {
      out.push({ id: n.id, type: "part", position: { x: col * COL_W, y: i * ROW_H }, data: { n, editing } });
      bottom = Math.max(bottom, (i + 1) * ROW_H);
    });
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

  const { nodes, edges } = useMemo(() => {
    if (!data) return { nodes: [] as Node[], edges: [] as Edge[] };
    const status = new Map(shownNodes.map((n) => [n.id, n.status]));
    const edges: Edge[] = shownEdges.map((e) => {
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
    return { nodes: layout(data, shownNodes, editing), edges };
  }, [data, shownNodes, shownEdges, editing, picked]);
  const view = useSavedLayout(LAYOUT_KEY, nodes);

  if (error && !data) return <p className="text-sm text-risk-high">{error}</p>;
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
      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
        {(["have", "partial", "missing"] as const).map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", STATUS[s].dot)} aria-hidden />
            {counts[s] ?? 0} {STATUS[s].label}
          </span>
        ))}
        <span>of {shownNodes.length} parts</span>
        {view.hasMoved && (
          <button type="button" onClick={view.reset} className="rounded-md border border-line px-2 py-0.5 hover:bg-subtle">Reset layout</button>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <span className={dirty ? "text-risk-medium" : ""}>{dirty ? "unsaved changes" : "editing: no changes yet"}</span>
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
          Edit mode: <b>Add card</b> puts a card in the column of the card you picked; drag from a card&apos;s right dot to
          another card&apos;s left dot to draw an arrow; click a card or an arrow to change or delete it. Nothing is written
          until you press Save.
        </p>
      )}
      <details className="rounded-lg border border-line bg-surface px-3 py-2 text-xs">
        <summary className="cursor-pointer font-medium">{data.about.title ?? "The end state"}: outcomes, stakeholders and how to read the map</summary>
        <div className="mt-3"><About data={data} /></div>
      </details>
      <PopupCanvas className={cn("relative min-w-0 overflow-hidden rounded-xl border border-line bg-subtle", full ? "min-h-0 flex-1" : "h-[max(520px,calc(100dvh-18rem))]")} hover={!editing} content={(id, kind) => {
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
        <ReactFlow key={full ? "full" : "inline"} nodes={view.nodes} edges={edges} onNodesChange={view.onNodesChange}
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
        Green: we have it today (maybe not yet where the end state puts it). Amber: some of it. Dashed grey: missing.
        Click a part for what exists today and what is missing.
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
