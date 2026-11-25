"use client";

import { useMemo, useState } from "react";
import { Background, ControlButton, Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import { Maximize2, Minimize2 } from "lucide-react";
import "@xyflow/react/dist/style.css";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { DataOverview, FlowNode } from "@/lib/api/data";
import { useAppTheme, useFullScreen, useSavedLayout } from "./diagram";
import { HEALTH, StatusBadge, ago, healthOf } from "./status";

const LAYER_LABEL: Record<string, string> = {
  upstream: "Upstream sources", ingestion: "Landing (local · lakehouse)", source: "Data sources",
  contract: "Serving contract", sync: "Sync", serving: "Serving", consumers: "Consumers",
};
const LAYOUT_KEY = "procintel.dataFlowLayout.v1";   // where this browser keeps the cards an admin moved

const COL_W = 250;
const ROW_H = 84;

type FlowData = { n: FlowNode };

function LayerNode({ data, selected }: NodeProps<Node<FlowData>>) {
  const n = data.n;
  const h = healthOf(n.status);
  return (
    <div className={cn("w-[210px] rounded-lg border-2 bg-surface px-3 py-2 text-left shadow-sm", h.border,
                       selected && "ring-2 ring-brand-2", n.selected && "outline outline-2 outline-offset-2 outline-brand")}>
      <Handle type="target" position={Position.Left} className="!size-1.5 !border-0 !bg-line" />
      <div className="flex items-center gap-1.5">
        <span className={cn("size-2 shrink-0 rounded-full", h.dot)} aria-hidden />
        <span className="truncate text-xs font-semibold">{n.label}</span>
        {n.selected && <span className="ml-auto rounded bg-brand px-1 text-[10px] text-on-brand">in use</span>}
      </div>
      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-ink-muted">{n.detail}</p>
      <Handle type="source" position={Position.Right} className="!size-1.5 !border-0 !bg-line" />
    </div>
  );
}

function HeadNode({ data }: NodeProps<Node<{ label: string }>>) {
  return <div className="w-[210px] text-[11px] font-semibold tracking-wide text-ink-muted uppercase">{data.label}</div>;
}

const NODE_TYPES = { layer: LayerNode, head: HeadNode };

/** Every layer of the backend's data path, left to right, with each part's live status; arrows show how data moves
 * (dashed: not in use or not set up). Click a part for its details. */
export function FlowView({ data }: { data: DataOverview }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [full, setFull] = useFullScreen();   // the map over the whole window; Esc closes it
  const theme = useAppTheme();
  const { nodes, edges } = useMemo(() => {
    const g = data.graph;
    const byLayer = new Map<string, FlowNode[]>(g.layers.map((l) => [l, []]));
    g.nodes.forEach((n) => byLayer.get(n.layer)?.push(n));
    const tallest = Math.max(...[...byLayer.values()].map((v) => v.length), 1);
    const nodes: Node[] = [];
    g.layers.forEach((layer, col) => {
      const items = byLayer.get(layer) ?? [];
      nodes.push({ id: `head:${layer}`, type: "head", position: { x: col * COL_W, y: -10 }, data: { label: LAYER_LABEL[layer] ?? layer },
                   selectable: false, draggable: false });   // column headings stay put
      const top = ((tallest - items.length) * ROW_H) / 2;
      items.forEach((n, row) => nodes.push({
        id: n.id, type: "layer", position: { x: col * COL_W, y: top + row * ROW_H + 30 }, data: { n },
        sourcePosition: Position.Right, targetPosition: Position.Left,
      }));
    });
    const status = new Map(g.nodes.map((n) => [n.id, n.status]));
    const edges: Edge[] = g.edges.map((e, i) => {
      const live = e.active && status.get(e.from) !== "off" && status.get(e.from) !== "planned";
      const failing = status.get(e.from) === "fail";
      const color = failing ? "var(--risk-high)" : live ? "var(--brand-2)" : "var(--line)";
      return {
        id: `e${i}`, source: e.from, target: e.to, label: e.label, animated: live && !failing,
        style: { stroke: color, strokeWidth: live ? 1.6 : 1.2, strokeDasharray: live ? undefined : "5 4" },
        labelStyle: { fontSize: 10, fill: "var(--ink-muted)" }, labelBgStyle: { fill: "var(--surface)" },
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
      };
    });
    return { nodes, edges };
  }, [data]);

  // cards the admin dragged keep their place through the live refreshes and page reloads (this browser only)
  const layout = useSavedLayout(LAYOUT_KEY, nodes);
  const node = data.graph.nodes.find((n) => n.id === picked) ?? null;
  const counts = data.graph.nodes.reduce<Record<string, number>>((a, n) => ({ ...a, [n.status]: (a[n.status] ?? 0) + 1 }), {});

  return (
    <div className={full ? "fixed inset-0 z-50 flex flex-col gap-3 bg-surface p-4" : "space-y-3"}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        {Object.entries(counts).map(([s, n]) => <StatusBadge key={s} status={s} label={`${n} ${HEALTH[s]?.label ?? s}`} />)}
        {layout.hasMoved && (
          <button type="button" onClick={layout.reset} className="rounded-md border border-line px-2 py-0.5 hover:bg-subtle"
                  title="Put every card back where the map places it">Reset layout</button>
        )}
        <span className="ml-auto">Source in use: <b className="text-foreground">{data.selectedSource}</b> · contract {data.contract.version}</span>
      </div>
      <div className={cn("grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_300px]", full && "min-h-0 flex-1")}>
        <div className={cn("min-w-0 overflow-hidden rounded-xl border border-line bg-subtle", full ? "h-full" : "h-[680px]")}>
          <ReactFlow key={full ? "full" : "inline"} nodes={layout.nodes} edges={edges} onNodesChange={layout.onNodesChange} nodeTypes={NODE_TYPES} fitView fitViewOptions={{ padding: 0.08 }}
            colorMode={theme} nodesConnectable={false} nodesDraggable
            onNodeClick={(_, n) => { if (n.type === "layer") setPicked(n.id); }} onPaneClick={() => setPicked(null)} minZoom={0.3}>
            <Background gap={24} size={1} />
            {/* + and - zoom; the fit-view button is left out (the map fits on opening), full screen takes its place */}
            <Controls showInteractive={false} showFitView={false}>
              <ControlButton onClick={() => setFull(!full)} title={full ? "Close full screen (Esc)" : "Full screen"}
                             aria-label={full ? "Close full screen" : "Show the map full screen"}>
                {full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
              </ControlButton>
            </Controls>
          </ReactFlow>
        </div>
        <Card className={cn("gap-3 py-4", full && "min-h-0 overflow-y-auto")}>
          <CardHeader className="px-4">
            <CardTitle className="text-sm">{node ? node.label : "Pick a part"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 px-4 text-xs">
            {node ? <NodeDetail node={node} data={data} /> : (
              <p className="text-ink-muted">
                Each box is one part of the data path, coloured by its live status. Data moves left to right: upstream
                sources are read by the connectors into the local store; a data source (local, Parquet or Databricks)
                is checked against the serving contract, and the sync copies it into the serving store the API reads.
                Drag a card to move it; this browser remembers the layout (Reset layout puts it back).
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2"><dt className="text-ink-muted">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>;
}

function NodeDetail({ node, data }: { node: FlowNode; data: DataOverview }) {
  const rows: [string, React.ReactNode][] = [["Status", <StatusBadge key="s" status={node.status} />], ["Layer", LAYER_LABEL[node.layer] ?? node.layer]];
  if (node.id.startsWith("conn:")) {
    const c = data.connectors.find((x) => `conn:${x.name}` === node.id);
    if (c) rows.push(["Reads", c.source], ["Mode", `${c.mode}, every ${c.every}`], ["Last success", c.lastSuccess ? ago(c.lastSuccess.at) : "none"],
                     ["Failures", String(c.failures)], ["Last error", c.lastError?.message ?? "none"], ["Next read", c.nextRead ? ago(c.nextRead).replace(" ago", "") : "next run"]);
  } else if (node.id.startsWith("src:")) {
    const s = data.sources.find((x) => `src:${x.name}` === node.id);
    if (s) {
      rows.push(["In use", s.selected ? "yes" : "no"], ["Set up", s.configured ? "yes" : "no"]);
      if (s.lastCheck?.counts) rows.push(["Contract", `${s.lastCheck.counts.pass} pass · ${s.lastCheck.counts.fail} fail · ${s.lastCheck.counts.known} known`],
                                         ["Checked", ago(s.lastCheck.checkedAt)]);
      if (s.lastCheck?.error) rows.push(["Error", s.lastCheck.error]);
    }
  } else if (node.id === "sync" && data.syncs[0]) {
    const r = data.syncs[0];
    rows.push(["Last run", `${r.mode} from ${r.source}`], ["Outcome", r.status], ["When", ago(r.started_at)], ...(r.error ? [["Error", r.error] as [string, string]] : []));
  } else if (node.id === "serving") {
    const s = data.serving;
    rows.push(["Engine", s.backend], ["Tables", String(s.tables ?? "?")], ["Rows", (s.rows ?? 0).toLocaleString()], ["Size", s.sizeMB ? `${s.sizeMB} MB` : "?"],
              ["Data as of", ago(s.asOf)], ["Rollback copy", s.rollbackCopy ? ago(s.rollbackCopy) : "none"]);
  } else if (node.id === "ingest" && data.refresh) {
    rows.push(["Last refresh", ago(data.refresh.finishedAt ?? data.refresh.startedAt)], ["Outcome", data.refresh.status],
              ["Steps", `${data.refresh.steps.length} (${Math.round(data.refresh.steps.reduce((a, s) => a + s.seconds, 0))} s)`]);
  }
  rows.push(["Detail", node.detail]);
  return <dl className="space-y-1.5">{rows.map(([k, v]) => <Row key={k} k={k} v={v} />)}</dl>;
}
