"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { concepts, type Concept } from "./concepts";
import { PrismIntro } from "./prism-intro";
import { drawScene } from "./scene";
import "./hero-scene.css";

/** One animated hero design. `children` (such as a call-to-action button) appear under the introduction;
 * `controls={false}` hides the replay button; `loop` plays the animation forwards and backwards without stopping. */
export function HeroScene({ concept, controls = true, loop = false, children }:
  { concept: Concept; controls?: boolean; loop?: boolean; children?: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [replay, setReplay] = useState(0);
  const [playback, setPlayback] = useState<"playing" | "paused" | "finished">("playing");
  const togglePlayback = useRef<(() => void) | null>(null);
  const { description } = concepts[concept];
  const landscape = concept === "landscape-memory";
  const duration = landscape ? 16000 : 4500;

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let lastFrame: number | undefined;
    let paused = false;
    let progress = 0;
    let direction = 1;   // loop: 1 plays forwards, -1 plays backwards
    let holdUntil = 0;   // loop: pause at each end until this time

    let scaleX = 1;
    let scaleY = 1;

    function paint() {
      if (!element || !context) return;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, element.width, element.height);
      context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      drawScene[concept](context, progress, element.clientWidth <= 640);
    }

    function resizeScene() {
      if (!element) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
      element.width = Math.round(element.clientWidth * ratio);
      element.height = Math.round(element.clientHeight * ratio);
      scaleX = element.width / 1200;
      scaleY = element.height / 600;
      paint();
    }

    function tick(now: number) {
      if (loop) return loopTick(now);
      progress = Math.min(progress + (now - (lastFrame ?? now)) / duration, 1);
      lastFrame = now;
      paint();
      if (progress < 1) frame = requestAnimationFrame(tick);
      else if (landscape) setPlayback("finished");
    }

    // Plays the same animation forwards, pauses 2 seconds, plays it backwards, pauses, and so on, so it never stops.
    function loopTick(now: number) {
      const elapsed = Math.min(now - (lastFrame ?? now), 100);  // capped: no jump after the tab was in the background
      lastFrame = now;
      if (now >= holdUntil) {
        progress = Math.min(Math.max(progress + direction * elapsed / duration, 0), 1);
        paint();
        if (progress === 1 || progress === 0) {
          direction = progress === 1 ? -1 : 1;
          holdUntil = now + 2000;
        }
      }
      frame = requestAnimationFrame(tick);
    }

    function play() {
      cancelAnimationFrame(frame);
      paused = false;
      lastFrame = undefined;
      direction = 1;
      holdUntil = 0;
      progress = motion.matches ? 1 : 0;
      paint();
      if (!motion.matches) frame = requestAnimationFrame(tick);
    }

    function updateMotionPreference() {
      play();
      if (landscape) setPlayback(motion.matches ? "finished" : "playing");
    }

    togglePlayback.current = () => {
      if (motion.matches || progress >= 1) return;
      paused = !paused;
      if (paused) cancelAnimationFrame(frame);
      else {
        lastFrame = undefined;
        frame = requestAnimationFrame(tick);
      }
      setPlayback(paused ? "paused" : "playing");
    };

    const resize = new ResizeObserver(resizeScene);
    resize.observe(element);
    resizeScene();
    motion.addEventListener("change", updateMotionPreference);
    play();
    return () => {
      cancelAnimationFrame(frame);
      togglePlayback.current = null;
      resize.disconnect();
      motion.removeEventListener("change", updateMotionPreference);
    };
  }, [concept, duration, landscape, loop, replay]);

  return (
    <section className="concept-hero" data-concept={concept} aria-labelledby="concept-title">
      <div className="concept-stage">
        <canvas ref={canvas} className="concept-canvas" role="img" aria-label={description} />
      </div>
      <div className="wrap concept-inner">
        <div className="concept-heading">
          <Image
            className="concept-world-bank"
            src="/prism/world-bank-ddg.svg"
            alt="World Bank Group — Development Data Group"
            width={1715}
            height={370}
            unoptimized
          />
          <PrismIntro titleId="concept-title" />
          {children}
        </div>
        {controls && <div className="concept-controls">
          {landscape && (
            <button className="concept-replay" type="button" disabled={playback === "finished"}
              onClick={() => togglePlayback.current?.()}>
              {playback === "paused" ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
              {playback === "paused" ? "Resume" : "Pause"}
            </button>
          )}
          <button className="concept-replay" type="button" onClick={() => {
            setPlayback("playing");
            setReplay((count) => count + 1);
          }}>
            <RotateCcw aria-hidden="true" /> Replay animation
          </button>
        </div>}
      </div>
    </section>
  );
}
