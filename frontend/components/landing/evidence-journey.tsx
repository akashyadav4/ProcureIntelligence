"use client";

import { useEffect, useRef } from "react";
import "./evidence-journey.css";

const stages = ["record", "comparison", "timeline", "lesson", "brief"];
const blend = (from: number, to: number, progress: number) => from + (to - from) * progress;

export function EvidenceJourney() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const main = element?.closest("main");
    const context = element?.getContext("2d");
    if (!element || !main || !context) return;

    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const theme = getComputedStyle(main);
    const recordColor = theme.getPropertyValue("--wb-blue").trim();
    const reportColor = theme.getPropertyValue("--wb-gold").trim();
    let frame = 0;
    let width = 0;
    let height = 0;
    let linked: HTMLElement[] = [];
    let lastScroll = window.scrollY;
    let activeTransition = 0;
    const played = new Set<number>();

    function release() {
      linked.forEach((part) => part.style.removeProperty("--evidence-fill"));
      linked = [];
    }

    function paint() {
      frame = 0;
      if (!context || !main) return;
      context.clearRect(0, 0, width, height);
      release();
      const scrollDelta = window.scrollY - lastScroll;
      lastScroll = window.scrollY;
      if (motion.matches) {
        activeTransition = 0;
        return;
      }

      // Measure the live results so filters, open passages, and brief replay
      // all change the endpoints of the same scroll transition.
      const groups = stages.map((stage) => [...main.querySelectorAll<HTMLElement>(`[data-evidence-shape="${stage}"]`)]
        .filter((part) => part.getClientRects().length && !part.closest("details:not([open]) .demo-disclosure-body")));
      if (!groups[3].length) {
        const report = main.querySelector<HTMLElement>(".lesson-visual .comparison-heading strong");
        if (report) groups[3] = [report];
      }
      const results = groups.map((group) => {
        const parts = group.flatMap((part) => [...part.getClientRects()].map((rect) => ({ rect, part })));
        const top = Math.min(...parts.map(({ rect }) => rect.top));
        const bottom = Math.max(...parts.map(({ rect }) => rect.bottom));
        return { parts, center: parts.length ? (top + bottom) / 2 : Infinity };
      });

      const line = height / 2;
      // Wait until the next section occupies a meaningful part of the viewport.
      const readingDistance = Math.max(40, Math.min(80, height * .08));
      const transitions = results.slice(1).map((incoming, offset) => {
        const outgoing = groups[offset][0]?.closest("section");
        const arriving = groups[offset + 1][0]?.closest("section");
        const arrivingTop = arriving?.getBoundingClientRect().top ?? Infinity;
        return {
          arrivingTop,
          sinceEntry: outgoing && arriving
            ? Math.min(
              -outgoing.getBoundingClientRect().top,
              height * .78 - arrivingTop,
              line - results[offset].center,
            ) - readingDistance
            : 0,
          toCenter: incoming.center - line,
        };
      });
      if (scrollDelta < 0) {
        activeTransition = 0;
        // Re-arm only after returning to the previous section.
        transitions.forEach(({ arrivingTop }, index) => {
          if (arrivingTop >= height || results[index].center >= line) {
            played.delete(index + 1);
          }
        });
        return;
      }

      // A section link can land inside the morph's scroll range.
      const destination = document.getElementById(location.hash.slice(1));
      if (destination && main.contains(destination)) {
        const top = destination.getBoundingClientRect().top;
        const offset = Number.parseFloat(getComputedStyle(destination).scrollMarginTop);
        if (Math.abs(top - offset) <= 2) {
          activeTransition = 0;
          return;
        }
      }

      const next = transitions.findIndex(({ sinceEntry, toCenter }) => sinceEntry > 0 && toCenter > 0) + 1;
      if (activeTransition !== next) activeTransition = 0;
      if (!next) return;

      const { sinceEntry, toCenter } = transitions[next - 1];
      // Layout updates can redraw an active morph, but only forward page
      // scrolling across the boundary can start one.
      if (!activeTransition && (played.has(next) || scrollDelta <= 0 || scrollDelta < sinceEntry)) return;

      const previous = results[next - 1];
      const incoming = results[next];
      const fromRects = previous.parts;
      const toRects = incoming.parts;
      if (!fromRects.length || !toRects.length) return;

      activeTransition = next;
      played.add(next);

      const time = sinceEntry / (sinceEntry + toCenter);
      const t = time * time * (3 - 2 * time);
      const lift = Math.min(1, time * 5);
      const settle = Math.max(0, 1 - toCenter / (height * .12));
      const from = groups[next - 1];
      const to = groups[next];

      linked = [...from, ...to];
      from.forEach((part) => part.style.setProperty("--evidence-fill", String(1 - lift)));
      to.forEach((part) => part.style.setProperty("--evidence-fill", String(settle)));

      const count = Math.max(fromRects.length, toRects.length);
      for (let index = 0; index < count; index++) {
        const { rect: a } = fromRects[Math.min(index, fromRects.length - 1)];
        const { rect: b, part } = toRects[Math.min(index, toRects.length - 1)];
        const x = blend(a.left, b.left, t);
        const y = blend(
          blend(a.top, b.top, t),
          line + blend(a.top - previous.center, b.top - incoming.center, t),
          lift * (1 - settle),
        );
        const w = blend(a.width, b.width, t);
        const h = blend(a.height, b.height, t);
        const report = part.dataset.evidenceTone === "report";
        const gold = next === 3 ? t : next === 4 ? blend(1, report ? 1 : 0, t) : 0;

        context.globalAlpha = lift * (1 - settle) * (next >= 3 ? .35 : .92);
        context.fillStyle = `color-mix(in srgb, ${recordColor}, ${reportColor} ${gold * 100}%)`;
        context.beginPath();
        context.roundRect(x, y, w, h, Math.min(h / 2, 6));
        context.fill();
      }
      context.globalAlpha = 1;
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(paint);
    }

    function resize() {
      if (!element || !context) return;
      width = element.clientWidth;
      height = element.clientHeight;
      const ratio = Math.min(devicePixelRatio || 1, 1.5);
      element.width = Math.round(width * ratio);
      element.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      schedule();
    }

    const observer = new ResizeObserver(schedule);
    const updates = new MutationObserver(schedule);
    updates.observe(main, { childList: true, subtree: true });
    main.querySelectorAll(".hero, .feature-story").forEach((section) => observer.observe(section));
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("hashchange", schedule);
    motion.addEventListener("change", resize);
    resize();

    return () => {
      cancelAnimationFrame(frame);
      release();
      observer.disconnect();
      updates.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("hashchange", schedule);
      motion.removeEventListener("change", resize);
    };
  }, []);

  return <canvas ref={canvas} className="evidence-journey" aria-hidden="true" />;
}
