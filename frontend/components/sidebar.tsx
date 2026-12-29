"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

import styles from "./sidebar.module.css";

const STEP = 16;

// What a person set for a sidebar, kept in this browser. Every sidebar on the page reads the same value, and the
// server render (no window) shows the sidebar open at its own width.
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function readKept(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function useKept(key: string) {
  const kept = useSyncExternalStore(subscribe, () => readKept(key), () => null);
  const keep = useCallback((next: string | null) => {
    try {
      if (next === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, next);
    } catch {
      return;
    }
    listeners.forEach((listener) => listener());
  }, [key]);
  return [kept, keep] as const;
}

/**
 * A sidebar that can be resized and closed. `width` is null until the person drags it: the sidebar then has its own
 * width. It is never wider than 60% of the window.
 */
export function useSidebar(name: string, { min = 240, max = 640 } = {}) {
  const [keptWidth, keepWidth] = useKept(`prism-${name}-sidebar-width`);
  const [closed, keepClosed] = useKept(`prism-${name}-sidebar-closed`);
  const clamp = (width: number) => Math.min(Math.max(min, Math.min(max, Math.round(window.innerWidth * 0.6))), Math.max(min, Math.round(width)));
  return {
    min, max,
    width: Number(keptWidth) ? clamp(Number(keptWidth)) : null,
    setWidth: (width: number | null) => keepWidth(width === null ? null : String(clamp(width))),
    open: !closed,
    setOpen: (open: boolean) => keepClosed(open ? null : "yes"),
  };
}
export type Sidebar = ReturnType<typeof useSidebar>;

// The edge of the sidebar: drag it, or focus it and press the arrow keys. A double click, or Home,
// gives the sidebar its own width back.
export function SidebarResizer({
  target,
  sidebar: { width, setWidth: onWidth, min, max },
}: {
  target: RefObject<HTMLElement | null>;
  sidebar: Sidebar;
}) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const current = () => width ?? target.current?.getBoundingClientRect().width ?? min;

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, width: current() };
    setDragging(true);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    onWidth(start.current.width + event.clientX - start.current.x);
  };
  const up = () => {
    start.current = null;
    setDragging(false);
  };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const by = event.shiftKey ? STEP * 4 : STEP;
    if (event.key === "ArrowLeft") onWidth(current() - by);
    else if (event.key === "ArrowRight") onWidth(current() + by);
    else if (event.key === "Home") onWidth(null);
    else return;
    event.preventDefault();
  };

  // While dragging, the whole page shows the resize cursor and no text is selected.
  useEffect(() => {
    if (!dragging) return;
    const { cursor, userSelect } = document.body.style;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    return () => {
      document.body.style.cursor = cursor;
      document.body.style.userSelect = userSelect;
    };
  }, [dragging]);

  const now = Math.round(width ?? target.current?.getBoundingClientRect().width ?? min);
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Sidebar width"
      aria-valuenow={now}
      aria-valuemin={min}
      aria-valuemax={max}
      title="Drag to change the width. Double-click to reset it."
      tabIndex={0}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={() => onWidth(null)}
      onKeyDown={key}
      data-dragging={dragging || undefined}
      className={`${styles.resizer} absolute inset-y-0 -end-1.5 z-30 w-3 cursor-col-resize touch-none outline-none`}
    >
      <span aria-hidden />
    </div>
  );
}
