"use client";

// The stages as shapes joined by wires, left to right in pipeline order, at most PER_ROW to a row: the document's
// stages first, then the question's. A stage pulses while it runs and the wire into it glows; a finished stage shows its
// headline number, and the wire out of it carries that number ("41 pages", "123 passages"). Clicking a stage selects it.
// Stages can be dragged; this browser remembers where (Reset layout puts them back). The full-screen button is in the
// corner controls, beside zoom.
import { useMemo } from "react";
import { Background, ControlButton, Controls, Handle, Panel, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import { AlertTriangle, CheckCircle2, Circle, Loader2, Maximize2, Minimize2, PauseCircle } from "lucide-react";
import "@xyflow/react/dist/style.css";
import { cn } from "@/lib/utils";
import type { DebugStage, RunStatus } from "@/lib/api/debug";
import { useAppTheme, useSavedLayout } from "@/components/data/diagram";
import { headline } from "./headline";
import styles from "./debug.module.css";

const PER_ROW = 4;   // stages per row before wrapping
const COL_W = 300;   // horizontal distance between stages: room for the label on the wire ("completion report")
const ROW_H = 120;   // vertical distance between rows
const PART_GAP = 40; // extra space between the document's rows and the question's
const NODE_W = 196;
const LAYOUT_KEY = "procintel.debugCanvasLayout.v1";   // where this browser keeps the stages an admin moved

type StageData = { stage: DebugStage; paused: boolean; selected: boolean };

/** How a stage looks for its status (and whether the whole run is paused). */
function statusLook(s: DebugStage, paused: boolean) {
  if (s.status === "running" && paused) return { icon: PauseCircle, label: "paused", cls: "border-risk-medium text-risk-medium" };
  switch (s.status) {
    case "running": return { icon: Loader2, label: s.progress ? `${s.progress.done} / ${s.progress.total}` : "running", cls: "border-brand-2 text-brand-2" };
    case "done": return { icon: CheckCircle2, label: s.ms != null ? `${(s.ms / 1000).toFixed(1)} s` : "done", cls: "border-brand text-brand" };
    case "failed": return { icon: AlertTriangle, label: "failed", cls: "border-risk-high text-risk-high" };
    default: return { icon: Circle, label: s.status === "stopped" ? "stopped" : "waiting", cls: "border-line text-ink-muted" };
  }
}

function StageNode({ data }: NodeProps<Node<StageData>>) {
  const { stage, paused, selected } = data;
  const look = statusLook(stage, paused);
  const Icon = look.icon;
  const running = stage.status === "running" && !paused;
  return (
    <div
      title={stage.does}
      style={{ width: NODE_W }}
      className={cn(
        "rounded-lg border-2 bg-surface px-3 py-2 text-left shadow-sm transition-colors",
        look.cls.split(" ")[0],
        selected && "ring-2 ring-brand-2 ring-offset-2 ring-offset-background",
        running && styles.running,
      )}
    >
      <Handle type="target" position={Position.Left} className="!opacity-0" />
      <div className="flex items-center gap-2">
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-subtle text-[11px] font-semibold text-ink-muted">
          {stage.number}
        </span>
        <span className="truncate text-sm font-semibold text-foreground">{stage.name}</span>
      </div>
      <div className={cn("mt-1 flex items-center gap-1 text-xs", look.cls.split(" ")[1])}>
        <Icon className={cn("size-3.5", running && "animate-spin")} aria-hidden />
        <span>{look.label}</span>
      </div>
      <div className="mt-0.5 truncate text-xs text-ink-muted">{stage.status === "done" ? headline(stage) : " "}</div>
      <Handle type="source" position={Position.Right} className="!opacity-0" />
    </div>
  );
}

const NODE_TYPES = { stage: StageNode };

/** Wires between consecutive stages of the same part. */
function wires(stages: DebugStage[]): Edge[] {
  const out: Edge[] = [];
  for (const part of ["document", "question"] as const) {
    const row = stages.filter((s) => s.part === part);
    row.slice(1).forEach((to, i) => {
      const from = row[i];
      const flowing = to.status === "running";
      const passed = from.status === "done" && (to.status === "done" || flowing);
      out.push({
        id: `${from.id}-${to.id}`, source: from.id, target: to.id, type: "smoothstep",
        className: flowing ? "flowing" : passed ? "passed" : undefined,
        label: from.status === "done" ? headline(from) : undefined,
        labelBgPadding: [4, 2],
        labelStyle: { fill: "var(--ink-muted)", fontSize: 11 },
        labelBgStyle: { fill: "var(--subtle)" },
      });
    });
  }
  return out;
}

/** Each stage's place: rows of PER_ROW, the question's rows below the document's; and the height the canvas needs. */
function layout(stages: DebugStage[], paused: boolean, selected: string | null) {
  const nodes: Node<StageData>[] = [];
  let top = 0;
  for (const part of ["document", "question"] as const) {
    const row = stages.filter((s) => s.part === part);
    row.forEach((s, i) => nodes.push({
      id: s.id, type: "stage",
      position: { x: (i % PER_ROW) * COL_W, y: top + Math.floor(i / PER_ROW) * ROW_H },
      data: { stage: s, paused, selected: s.id === selected },
    }));
    if (row.length) top += Math.ceil(row.length / PER_ROW) * ROW_H + PART_GAP;
  }
  return { nodes, height: Math.max(170, top + 40) };
}

export function DebugCanvas({ stages, status, selected, onSelect, full, onToggleFull }: {
  stages: DebugStage[];
  status: RunStatus;
  selected: string | null;
  onSelect: (id: string) => void;
  full: boolean;                 // shown over the whole window
  onToggleFull: () => void;
}) {
  const theme = useAppTheme();
  const paused = status === "paused" || status === "interrupted";
  const { nodes: placed, height } = useMemo(() => layout(stages, paused, selected), [stages, paused, selected]);
  const edges = useMemo(() => wires(stages), [stages]);
  const moved = useSavedLayout(LAYOUT_KEY, placed);   // positions the admin dragged, over the computed ones

  return (
    <div className={cn("w-full rounded-lg border border-line bg-subtle", styles.flow)} style={{ height: full ? "62vh" : height }}>
      <ReactFlow
        key={full ? "full" : "inline"}               // refit when the canvas changes size
        nodes={moved.nodes} edges={edges} nodeTypes={NODE_TYPES} onNodesChange={moved.onNodesChange}
        onNodeClick={(_, n) => onSelect(n.id)}
        fitView fitViewOptions={{ padding: 0.15 }} minZoom={0.3} maxZoom={1.6} colorMode={theme}
        nodesDraggable nodesConnectable={false} elementsSelectable={false} panOnScroll={false}
        zoomOnScroll={full}                          // inline, the wheel scrolls the page; full screen, it zooms
        preventScrolling={full}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={20} size={1} />
        {/* + and - zoom; the fit-view button is left out (the canvas fits on opening), full screen takes its place */}
        <Controls showInteractive={false} showFitView={false}>
          <ControlButton onClick={onToggleFull} title={full ? "Close full screen (Esc)" : "Full screen"}
            aria-label={full ? "Close full screen" : "Show the pipeline full screen"}>
            {full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
          </ControlButton>
        </Controls>
        {moved.hasMoved && (
          <Panel position="top-right">
            <button type="button" onClick={moved.reset} title="Put every stage back where the canvas places it"
              className="rounded-md border border-line bg-surface px-2 py-0.5 text-xs hover:bg-subtle">Reset layout</button>
          </Panel>
        )}
      </ReactFlow>
    </div>
  );
}
