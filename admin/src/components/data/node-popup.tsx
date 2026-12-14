"use client";

import { useCallback, useEffect, useState } from "react";
import type { Edge, Node } from "@xyflow/react";
import { X } from "lucide-react";

const GAP = 10;          // between the card and its popup, in pixels
const EDGE = 8;         // the least space kept to the canvas edges
let hideTimer: ReturnType<typeof setTimeout> | undefined;   // one popup is open at a time on a page, so the timer is shared
const HIDE_MS = 160;    // a hover popup stays this long after the pointer leaves, so the pointer can move onto it

type Spot = { id: string; kind: "node" | "edge"; x: number; y: number; flip: boolean; pinned: boolean };
type Box = { left: number; right: number; top: number; bottom: number };
export type PopupContent = { title: React.ReactNode; body: React.ReactNode };

/** The popup of a canvas (a React Flow diagram): what the side panel used to show, as a small card beside the card or arrow the
 * pointer is on. It takes only the size its text needs. Hover shows it and moving away hides it; a click keeps it open (with a close
 * button; Escape, a click on the empty canvas or dragging a card closes it). With `hover: false` (edit mode) only a click opens it.
 *   const pop = useCanvasPopup();
 *   <div ref={pop.setCanvas} className="relative ..."><ReactFlow {...pop.handlers} /> <CanvasPopup pop={pop} content={(id, kind) => ({ title, body })} /></div> */
export function useCanvasPopup({ hover = true }: { hover?: boolean } = {}) {
  const [boxEl, setBoxEl] = useState<HTMLDivElement | null>(null);   // the canvas, by callback ref (state, not a ref object)
  const [spot, setSpot] = useState<Spot | null>(null);
  const cancel = () => clearTimeout(hideTimer);
  const close = useCallback(() => { clearTimeout(hideTimer); setSpot(null); }, []);
  const hideSoon = () => { cancel(); hideTimer = setTimeout(() => setSpot((s) => (s?.pinned ? s : null)), HIDE_MS); };

  function at(r: Box, id: string, kind: Spot["kind"], pinned: boolean): Spot | null {
    const c = boxEl?.getBoundingClientRect();
    if (!c) return null;
    const flip = r.right - c.left + GAP + 380 > c.width && r.left - c.left > c.width - (r.right - c.left);   // no room on the right, more on the left
    return { id, kind, flip, pinned, y: r.top - c.top, x: flip ? c.width - (r.left - c.left) + GAP : r.right - c.left + GAP };
  }
  const onNodeMouseEnter = (e: React.MouseEvent, n: Node) => {
    cancel();
    if (!hover) return;
    const s = at((e.currentTarget as HTMLElement).getBoundingClientRect(), n.id, "node", false);
    if (s) setSpot((cur) => (cur?.pinned ? cur : s));      // a popup kept open stays until it is closed
  };
  const onNodeClick = (e: React.MouseEvent, n: Node) => {
    cancel();
    const s = at((e.currentTarget as HTMLElement).getBoundingClientRect(), n.id, "node", true);
    if (s) setSpot(s);
  };
  const onEdgeClick = (e: React.MouseEvent, edge: Edge) => {
    cancel();
    const s = at({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, edge.id, "edge", true);
    if (s) setSpot(s);
  };

  useEffect(() => {
    if (!spot) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [spot, close]);
  // the popup calls this as its ref: it keeps the popup inside the canvas, whatever its height (runs again on every render)
  const fit = (p: HTMLDivElement | null) => {
    if (!p || !boxEl || !spot) return;
    // inside the part of the canvas that is on screen (the canvas can be taller than the window)
    const r = boxEl.getBoundingClientRect();
    const top = Math.max(0, -r.top) + EDGE, bottom = Math.min(boxEl.clientHeight, window.innerHeight - r.top) - EDGE;
    p.style.top = `${Math.max(top, Math.min(spot.y, bottom - p.offsetHeight))}px`;
  };

  const handlers = {
    onNodeMouseEnter, onNodeMouseLeave: () => { if (hover) hideSoon(); }, onNodeClick, onEdgeClick,
    onPaneClick: close, onNodeDragStart: close,
  };
  return { setCanvas: setBoxEl, fit, spot, handlers: { ...handlers, close }, close, cancel, hideSoon };
}

export type CanvasPop = Omit<ReturnType<typeof useCanvasPopup>, "setCanvas">;

/** The popup itself: `content` says what to show for the card or arrow with that id, or null for none. */
export function CanvasPopup({ pop, content }: { pop: CanvasPop; content: (id: string, kind: "node" | "edge") => PopupContent | null }) {
  const { spot, fit, close, cancel, hideSoon } = pop;
  const c = spot ? content(spot.id, spot.kind) : null;
  if (!spot || !c) return null;
  return (
    <div ref={fit} role="dialog" aria-label={typeof c.title === "string" ? c.title : "Details"}
      onMouseEnter={cancel} onMouseLeave={() => { if (!spot.pinned) hideSoon(); }}
      style={{ top: spot.y, ...(spot.flip ? { right: spot.x } : { left: spot.x }) }}
      className="absolute z-20 max-h-[min(calc(100%-16px),calc(100dvh-96px))] w-max max-w-[min(26rem,calc(100%-16px))] overflow-y-auto rounded-lg border border-line bg-surface p-3 text-xs shadow-[0_8px_24px_rgba(0,0,0,0.2)]">
      <div className="mb-2 flex items-start gap-2">
        <p className="text-sm font-semibold">{c.title}</p>
        {spot.pinned && (
          <button type="button" onClick={close} aria-label="Close" className="-mr-1 -mt-0.5 ml-auto rounded p-0.5 text-ink-muted hover:bg-subtle hover:text-foreground">
            <X size={14} aria-hidden />
          </button>
        )}
      </div>
      {c.body}
    </div>
  );
}

export type CanvasHandlers = ReturnType<typeof useCanvasPopup>["handlers"];

/** A canvas with its popup: wraps a React Flow diagram, which gets the handlers to spread onto it. The element ref lives here, not in the
 * screens, so they use the handlers like any other props.
 *   <PopupCanvas className="..." hover={!editing} content={(id, kind) => ({ title, body })}>{(h) => <ReactFlow onNodeClick={h.onNodeClick} ... />}</PopupCanvas> */
export function PopupCanvas({ className, hover = true, content, children }: {
  className?: string; hover?: boolean; content: (id: string, kind: "node" | "edge") => PopupContent | null; children: (h: CanvasHandlers) => React.ReactNode;
}) {
  const { setCanvas, ...pop } = useCanvasPopup({ hover });
  return (
    <div ref={setCanvas} className={className}>
      {children(pop.handlers)}
      <CanvasPopup pop={pop} content={content} />
    </div>
  );
}
