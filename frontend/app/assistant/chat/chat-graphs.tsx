"use client";

import { useEffect, useRef } from "react";
import styles from "./chat.module.css";

/** Space between the dots, px. Wider than the report canvas (20). Same value as .dots in chat.module.css. */
const GAP = 40;
/** Below this width, px, there is no room beside the words: the dots show alone. */
const ROOM = 640;
/** Seconds one graph takes to form, float and fade, before the next one forms in its place. */
const LIFE = 34;
const FADE = 4;
/** Seconds between one node and the next, and for a line to reach its node. */
const STEP = 1.3;
const GROW = 1.6;

/** Where graphs form, as shares of the width and height: round the edges, clear of the words. */
const SPOTS = [
  [0.1, 0.24],
  [0.9, 0.7],
  [0.88, 0.2],
  [0.12, 0.76],
  [0.34, 0.92],
  [0.66, 0.08],
] as const;

type Node = { x: number; y: number; r: number; phase: number };
type Edge = { from: number; to: number; at: number };
type Graph = { nodes: Node[]; edges: Edge[] };

/** Repeatable random numbers, so a graph is the same on every frame without keeping any state. */
function randomFrom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Whether the lines a-b and c-d cross between their ends. */
function cross(a: Node, b: Node, c: Node, d: Node): boolean {
  const side = (p: Node, q: Node, r: Node) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** Seven or eight nodes on the dots round 0,0. Each joins its nearest earlier node; two more lines close loops. */
function makeGraph(seed: number): Graph {
  const random = randomFrom(seed);
  const count = random() < 0.5 ? 7 : 8;
  const nodes: Node[] = [];
  const far = (a: Node, b: Node) => Math.hypot(a.x - b.x, a.y - b.y);
  for (let tries = 0; nodes.length < count && tries < 400; tries++) {
    const node = {
      x: (Math.floor(random() * 7) - 3) * GAP,
      y: (Math.floor(random() * 5) - 2) * GAP,
      r: 3 + random() * 2.5,
      phase: random() * Math.PI * 2,
    };
    if (nodes.every((other) => far(other, node) > GAP * 1.5)) nodes.push(node);
  }
  const edges: Edge[] = [];
  nodes.forEach((node, to) => {
    if (to === 0) return;
    const near = nodes.slice(0, to).reduce((best, other, i) => (far(other, node) < far(nodes[best], node) ? i : best), 0);
    edges.push({ from: near, to, at: to * STEP });
  });
  const spare = nodes
    .flatMap((a, from) => nodes.slice(from + 1).map((b, i) => ({ from, to: from + 1 + i, length: far(a, b) })))
    .filter((e) => !edges.some((o) => o.from === e.from && o.to === e.to))
    .filter((e) => !edges.some((o) => cross(nodes[e.from], nodes[e.to], nodes[o.from], nodes[o.to])))
    .sort((a, b) => a.length - b.length);
  spare.slice(0, 2).forEach(({ from, to }, i) => edges.push({ from, to, at: (nodes.length + i) * STEP }));
  return { nodes, edges };
}

/** The dot nearest to a place, with room for the graph's cells on both sides: a graph forms out of the pattern. */
function onDot(place: number, size: number, cells: number): number {
  const last = Math.floor(size / GAP - 1) - cells;
  return (Math.max(cells, Math.min(last, Math.round(place / GAP - 0.5))) + 0.5) * GAP;
}

const ease = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

function draw(ctx: CanvasRenderingContext2D, width: number, height: number, seconds: number, busy: boolean, still: boolean) {
  ctx.clearRect(0, 0, width, height);
  if (width < ROOM) return;
  SPOTS.forEach(([sx, sy], spot) => {
    const clock = seconds + (spot * LIFE) / SPOTS.length + LIFE / 2;
    const turn = still ? 0 : Math.floor(clock / LIFE);
    const age = still ? LIFE / 2 : clock % LIFE;
    const { nodes, edges } = makeGraph(turn * SPOTS.length + spot + 1);
    const shown = ease((LIFE - age) / FADE);
    const random = randomFrom(turn * 97 + spot);
    const cx = onDot(sx * width + (random() * 2 - 1) * GAP, width, 3);
    const cy = onDot(sy * height + (random() * 2 - 1) * GAP, height, 2);
    // Each node leaves its dot slowly and then floats on its own.
    const at = nodes.map((node, i) => {
      const loose = ease((age - i * STEP) / 8);
      return {
        x: cx + node.x + Math.sin(age * 0.42 + node.phase) * 13 * loose,
        y: cy + node.y + Math.cos(age * 0.34 + node.phase * 1.7) * 13 * loose,
      };
    });
    ctx.lineWidth = 1.25;
    edges.forEach((edge, i) => {
      const grown = ease((age - edge.at + GROW) / GROW);
      if (grown === 0) return;
      const a = at[edge.from];
      const b = at[edge.to];
      ctx.globalAlpha = 0.34 * shown;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x + (b.x - a.x) * grown, a.y + (b.y - a.y) * grown);
      ctx.stroke();
      // While an answer is prepared, a light runs along the lines, one after the other.
      const run = (seconds / 1.5 + spot * 1.3) % edges.length;
      if (busy && !still && grown === 1 && Math.floor(run) === i) {
        const t = run - i;
        ctx.globalAlpha = Math.sin(t * Math.PI) * shown;
        ctx.beginPath();
        ctx.arc(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    nodes.forEach((node, i) => {
      const born = ease((age - i * STEP) / 0.9);
      if (born === 0) return;
      ctx.beginPath();
      ctx.arc(at[i].x, at[i].y, node.r * born, 0, Math.PI * 2);
      ctx.globalAlpha = 0.7 * shown;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(at[i].x, at[i].y, (node.r + 5) * born, 0, Math.PI * 2);
      ctx.globalAlpha = 0.12 * shown;
      ctx.fill();
    });
  });
}

// Behind the chat: dots, and small graphs that form on them, float and fade. Decorative, so hidden from screen
// readers; for people who ask for less motion the graphs are there but still. Ported from Report FE.
export function ChatGraphs({ busy, talking }: { busy: boolean; talking: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let last = 0;
    let seen = true;
    const paint = (now: number) => {
      // The colour is read each time, so a change of theme shows at once.
      const color = getComputedStyle(canvas).color;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      draw(ctx, canvas.clientWidth, canvas.clientHeight, now / 1000, busy, reduced.matches);
    };
    const loop = (now: number) => {
      // Slow motion needs no more than 30 frames a second.
      if (seen && now - last > 30) {
        last = now;
        paint(now);
      }
      frame = requestAnimationFrame(loop);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      if (reduced.matches) paint(0);
      else frame = requestAnimationFrame(loop);
    };
    const resize = new ResizeObserver(() => {
      const scale = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = canvas.clientWidth * scale;
      canvas.height = canvas.clientHeight * scale;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      paint(performance.now());
    });
    const theme = new MutationObserver(() => paint(performance.now()));
    const view = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
    });
    view.observe(canvas);
    resize.observe(canvas);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    reduced.addEventListener("change", start);
    start();
    return () => {
      cancelAnimationFrame(frame);
      view.disconnect();
      resize.disconnect();
      theme.disconnect();
      reduced.removeEventListener("change", start);
    };
  }, [busy]);

  return (
    <div aria-hidden data-talking={talking} className={`${styles.backdrop} pointer-events-none absolute inset-0 -z-10`}>
      <div className={`${styles.dots} absolute inset-0`} />
      <canvas ref={ref} className={`${styles.graphs} absolute inset-0 size-full`} />
    </div>
  );
}
