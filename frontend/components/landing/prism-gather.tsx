"use client";

import { useCallback, useEffect, useRef } from "react";

/*
 * "PRISM" drawn as bubbles, following Ant Motion's LogoGather source
 * (motion.ant.design):
 * - intro: the logo is drawn as solid white strokes, one after another
 *   (300 ms delay, ~250 ms each), then at 1400 ms the drawing fades out and the
 *   bubbles fade in over 800 ms;
 * - the logo is sampled on a grid 1/11 of its width; each point is a bubble
 *   12–30 px across (scaled with the grid), tinted rgb(160–255, 255, 255), with
 *   its own opacity 0.1–0.5;
 * - every 9 s the bubbles toggle between the logo and a scatter over the whole
 *   banner: scale 0.1–2.5, opacity ×0.1–0.5, 500–1000 ms easeInOutQuint, no delay;
 * - the gather is 800 ms easeInOutQuint with up to 500 ms random delay;
 * - each bubble floats ±10 px vertically and ±5 px horizontally, 3 s
 *   easeInOutQuad yoyo, with up to 1 s random delay;
 * - entering the logo gathers it and stops the cycle; leaving scatters it at
 *   once and restarts the 9 s cycle.
 */

const WORD = "PRISM";
const BASE_GRID = 24;
const CYCLE_MS = 9000;
const GATHER_MS = 800;
const GATHER_DELAY_MS = 500;
const FLOAT_MS = 3000;
const INTRO_DELAY_MS = 300;
const INTRO_LETTER_MS = 250;
const INTRO_SWAP_MS = 1400;
const INTRO_FADE_MS = 800;

type Look = { x: number; y: number; scale: number; alpha: number };
type Bubble = {
  homeX: number; homeY: number;
  size: number; color: string; opacity: number;
  from: Look; to: Look; start: number; duration: number;
  floatX: number; floatY: number; floatDelay: number;
};
type Layout = {
  font: string; lineWidth: number; y: number; height: number;
  letters: Array<{ char: string; x: number; width: number }>;
};

const easeInOutQuint = (t: number) => (t < .5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2);
const easeInOutQuad = (t: number) => (t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const random = (min: number, max: number) => min + Math.random() * (max - min);

function lookAt(b: Bubble, clock: number): Look {
  const t = b.duration <= 0 ? 1 : clamp01((clock - b.start) / b.duration);
  const e = easeInOutQuint(t);
  return {
    x: b.from.x + (b.to.x - b.from.x) * e,
    y: b.from.y + (b.to.y - b.from.y) * e,
    scale: b.from.scale + (b.to.scale - b.from.scale) * e,
    alpha: b.from.alpha + (b.to.alpha - b.from.alpha) * e,
  };
}

/* Lay the word out in the stage box, letter by letter with a clear gap, and
   stroke as well as fill it so the letters read as thick strokes, like Ant
   Motion's stroked "M". Returns the layout (for the intro drawing) and the grid
   points where the glyphs are solid. */
function layoutWord(boxWidth: number, boxHeight: number, offsetX: number, offsetY: number) {
  const grid = Math.max(10, Math.min(BASE_GRID, Math.round(boxWidth / 40)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(boxWidth);
  canvas.height = Math.ceil(boxHeight);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-prism").trim() || "sans-serif";
  const layout: Layout = { font: "", lineWidth: grid * .3, y: 0, height: 0, letters: [] };
  if (!ctx) return { grid, layout, points: [] as Array<[number, number]> };

  const letters = [...WORD];
  const spacing = grid * 1.6;
  const widthAt = (size: number) => {
    ctx.font = `800 ${size}px ${family}`;
    return letters.reduce((sum, letter) => sum + ctx.measureText(letter).width, 0) + spacing * (letters.length - 1);
  };
  let size = boxHeight * 1.05;
  size = Math.min(size, size * (boxWidth - grid) / widthAt(size));
  const total = widthAt(size);
  const y = boxHeight / 2 + size * .05;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ctx.strokeStyle = "#000";
  ctx.lineJoin = "round";
  ctx.lineWidth = layout.lineWidth;
  layout.font = ctx.font;
  layout.y = offsetY + y;
  layout.height = size;
  let x = (boxWidth - total) / 2;
  for (const char of letters) {
    const width = ctx.measureText(char).width;
    ctx.fillText(char, x, y);
    ctx.strokeText(char, x, y);
    layout.letters.push({ char, x: offsetX + x, width });
    x += width + spacing;
  }

  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const points: Array<[number, number]> = [];
  for (let py = Math.floor(grid / 2); py < canvas.height; py += grid) {
    for (let px = Math.floor(grid / 2); px < canvas.width; px += grid) {
      if (data[(py * canvas.width + px) * 4 + 3] > 150) points.push([offsetX + px, offsetY + py]);
    }
  }
  return { grid, layout, points };
}

export function PrismGather() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bubblesRef = useRef<Bubble[]>([]);
  const layoutRef = useRef<Layout | null>(null);
  const sizeRef = useRef({ width: 0, height: 0, unit: 1 });
  const clockRef = useRef(0);
  const lastRef = useRef(0);
  const introEndRef = useRef(0);
  const gatheredRef = useRef(true);
  const nextToggleRef = useRef(Infinity);
  const hoverRef = useRef(false);
  const reducedRef = useRef(false);
  const visibleRef = useRef(true);
  const frameRef = useRef(0);

  const gather = useCallback(() => {
    const clock = clockRef.current;
    for (const b of bubblesRef.current) {
      b.from = lookAt(b, clock);
      b.to = { x: b.homeX, y: b.homeY, scale: 1, alpha: 1 };
      b.start = clock + random(0, GATHER_DELAY_MS);
      b.duration = GATHER_MS;
    }
    gatheredRef.current = true;
  }, []);

  const disperse = useCallback(() => {
    const clock = clockRef.current;
    const { width, height } = sizeRef.current;
    for (const b of bubblesRef.current) {
      b.from = lookAt(b, clock);
      b.to = { x: random(0, width), y: random(0, height), scale: random(.1, 2.5), alpha: random(.1, .5) };
      b.start = clock;
      b.duration = random(500, 1000);
    }
    gatheredRef.current = false;
  }, []);

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { width, height } = sizeRef.current;
    const clock = clockRef.current;
    const still = reducedRef.current;
    ctx.clearRect(0, 0, width, height);

    // Intro: the word drawn in solid white, letter by letter, then swapped for bubbles.
    const introStart = introEndRef.current - INTRO_SWAP_MS;
    const sinceIntro = clock - introStart;
    const swap = still ? 1 : clamp01((sinceIntro - INTRO_SWAP_MS) / INTRO_FADE_MS);
    const layout = layoutRef.current;
    if (layout && swap < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - swap;
      ctx.font = layout.font;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = ctx.strokeStyle = "#fff";
      ctx.lineJoin = "round";
      ctx.lineWidth = layout.lineWidth;
      layout.letters.forEach((letter, index) => {
        const reveal = clamp01((sinceIntro - INTRO_DELAY_MS - index * INTRO_LETTER_MS) / INTRO_LETTER_MS);
        if (reveal <= 0) return;
        ctx.save();
        ctx.beginPath();
        ctx.rect(letter.x - layout.lineWidth, layout.y - layout.height, (letter.width + layout.lineWidth * 2) * reveal, layout.height * 2);
        ctx.clip();
        ctx.fillText(letter.char, letter.x, layout.y);
        ctx.strokeText(letter.char, letter.x, layout.y);
        ctx.restore();
      });
      ctx.restore();
    }
    if (swap <= 0) return;

    for (const b of bubblesRef.current) {
      const look = still ? { x: b.homeX, y: b.homeY, scale: 1, alpha: 1 } : lookAt(b, clock);
      let { x, y } = look;
      if (!still) {
        const leg = (Math.max(0, clock - b.floatDelay) / FLOAT_MS) % 2;
        const f = easeInOutQuad(leg < 1 ? leg : 2 - leg);
        // Ant floats in absolute pixels whatever the logo size, so the drift
        // speed matches; only bubble size follows the grid.
        x += b.floatX * f;
        y += b.floatY * f;
      }
      ctx.globalAlpha = b.opacity * look.alpha * swap;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(.5, b.size / 2 * look.scale), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, []);

  const tick = useCallback(function loop(now: number) {
    frameRef.current = 0;
    if (!visibleRef.current || reducedRef.current) return;
    const dt = lastRef.current ? Math.min(50, now - lastRef.current) : 16;
    lastRef.current = now;
    clockRef.current += dt;
    if (!hoverRef.current && clockRef.current >= nextToggleRef.current) {
      if (gatheredRef.current) disperse(); else gather();
      nextToggleRef.current = clockRef.current + CYCLE_MS;
    }
    draw();
    frameRef.current = requestAnimationFrame(loop);
  }, [draw, disperse, gather]);

  const kick = useCallback(() => {
    if (frameRef.current || !visibleRef.current || reducedRef.current) return;
    lastRef.current = 0;
    frameRef.current = requestAnimationFrame(tick);
  }, [tick]);

  const build = useCallback((intro: boolean) => {
    const stage = stageRef.current, canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const area = canvas.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    if (area.width < 10 || box.width < 10) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(area.width * ratio);
    canvas.height = Math.round(area.height * ratio);
    canvas.getContext("2d")?.setTransform(ratio, 0, 0, ratio, 0, 0);

    const { grid, layout, points } = layoutWord(box.width, box.height, box.left - area.left, box.top - area.top);
    const unit = grid / BASE_GRID;
    sizeRef.current = { width: area.width, height: area.height, unit };
    layoutRef.current = layout;
    const clock = clockRef.current;
    if (intro) introEndRef.current = clock + INTRO_SWAP_MS;
    bubblesRef.current = points.map(([homeX, homeY]) => {
      const rest = { x: homeX, y: homeY, scale: 1, alpha: 1 };
      return {
        homeX, homeY,
        size: random(12, 30) * unit,
        color: `rgb(${Math.round(random(160, 255))}, 255, 255)`,
        opacity: random(.1, .5),
        from: rest, to: rest, start: clock, duration: 0,
        floatX: (Math.random() * 2 - 1) * 5 || 2.5,
        floatY: (Math.random() * 2 - 1) * 10 || 5,
        floatDelay: random(0, 1000),
      };
    });
    gatheredRef.current = true;
    nextToggleRef.current = Math.max(clock, introEndRef.current) + CYCLE_MS;
    draw();
    kick();
  }, [draw, kick]);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => {
      reducedRef.current = motion.matches;
      draw();
      kick();
    };
    reducedRef.current = motion.matches;
    motion.addEventListener("change", syncMotion);

    let cancelled = false;
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-prism").trim();
    (family ? document.fonts.load(`800 64px ${family}`, WORD) : Promise.resolve())
      .catch(() => undefined)
      .then(() => { if (!cancelled) build(true); });

    let lastWidth = 0;
    const resize = new ResizeObserver(() => {
      const width = Math.round(canvasRef.current?.getBoundingClientRect().width ?? 0);
      if (lastWidth && Math.abs(width - lastWidth) > 2) build(false);
      lastWidth = width;
    });
    if (canvasRef.current) resize.observe(canvasRef.current);
    if (stageRef.current) resize.observe(stageRef.current);

    const seen = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry.isIntersecting && document.visibilityState === "visible";
      kick();
    });
    if (canvasRef.current) seen.observe(canvasRef.current);
    const onVisibility = () => {
      visibleRef.current = document.visibilityState === "visible";
      kick();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      motion.removeEventListener("change", syncMotion);
      resize.disconnect();
      seen.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    };
  }, [build, draw, kick]);

  // As in Ant Motion: entering gathers the logo and stops the cycle; leaving
  // scatters it straight away and restarts the 9 s cycle.
  const introDone = () => clockRef.current >= introEndRef.current;
  const onPointerEnter = () => {
    if (!introDone()) return;
    hoverRef.current = true;
    if (!gatheredRef.current) gather();
    nextToggleRef.current = Infinity;
  };
  const onPointerLeave = () => {
    if (!hoverRef.current) return;
    hoverRef.current = false;
    if (gatheredRef.current) disperse();
    nextToggleRef.current = clockRef.current + CYCLE_MS;
  };

  return (
    <div className="prism-gather">
      <canvas ref={canvasRef} className="prism-gather-canvas" aria-hidden="true" />
      <div
        ref={stageRef}
        className="prism-gather-stage"
        role="img"
        aria-label="PRISM"
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
      />
    </div>
  );
}
