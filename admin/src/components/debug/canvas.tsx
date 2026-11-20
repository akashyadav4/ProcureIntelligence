"use client";

// The stages as shapes joined by wires, left to right in pipeline order, at most PER_ROW to a row: the document's
// stages first, then the question's. A stage pulses while it runs and the wire into it glows; a finished stage shows its
// headline number, and the wire out of it carries that number ("41 pages", "123 passages"). Clicking a stage selects it.
import { useMemo } from "react";
import { Background, Handle, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import { AlertTriangle, CheckCircle2, Circle, Loader2, PauseCircle } from "lucide-react";
import "@xyflow/react/dist/style.css";
import { cn } from "@/lib/utils";
import type { DebugStage, RunStatus } from "@/lib/api/debug";
import { headline } from "./headline";
import styles from "./debug.module.css";

const PER_ROW = 5;   // stages per row before wrapping
const COL_W = 270;   // horizontal distance between stages: room for the label on the wire
const ROW_H = 120;   // vertical distance between rows
const PART_GAP = 40; // extra space between the document's rows and the question's
const NODE_W = 196;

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
      id: s.id, type: "stage", draggable: false,
      position: { x: (i % PER_ROW) * COL_W, y: top + Math.floor(i / PER_ROW) * ROW_H },
      data: { stage: s, paused, selected: s.id === selected },
    }));
    if (row.length) top += Math.ceil(row.length / PER_ROW) * ROW_H + PART_GAP;
  }
  return { nodes, height: Math.max(170, top + 40) };
}

export function DebugCanvas({ stages, status, selected, onSelect }: {
  stages: DebugStage[];
  status: RunStatus;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const paused = status === "paused" || status === "interrupted";
  const { nodes, height } = useMemo(() => layout(stages, paused, selected), [stages, paused, selected]);
  const edges = useMemo(() => wires(stages), [stages]);

  return (
    <div className={cn("w-full rounded-lg border border-line bg-subtle", styles.flow)} style={{ height }}>
      <ReactFlow
        nodes={nodes} edges={edges} nodeTypes={NODE_TYPES}
        onNodeClick={(_, n) => onSelect(n.id)}
        fitView fitViewOptions={{ padding: 0.15 }} minZoom={0.4} maxZoom={1.4}
        nodesConnectable={false} elementsSelectable={false} panOnScroll={false} zoomOnScroll={false}
        preventScrolling={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={20} size={1} />
      </ReactFlow>
    </div>
  );
}
