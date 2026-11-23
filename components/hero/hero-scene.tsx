"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { concepts, type Concept } from "./concepts";
import { PrismIntro } from "./prism-intro";
import { drawScene } from "./scene";
import "./hero-scene.css";

export function HeroScene({ concept }: { concept: Concept }) {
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
      progress = Math.min(progress + (now - (lastFrame ?? now)) / duration, 1);
      lastFrame = now;
      paint();
      if (progress < 1) frame = requestAnimationFrame(tick);
      else if (landscape) setPlayback("finished");
    }

    function play() {
      cancelAnimationFrame(frame);
      paused = false;
      lastFrame = undefined;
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
  }, [concept, duration, landscape, replay]);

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
        </div>
        <div className="concept-controls">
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
        </div>
      </div>
    </section>
  );
}
