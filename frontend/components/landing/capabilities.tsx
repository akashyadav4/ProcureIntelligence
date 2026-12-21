"use client";

import { ArrowRight, BookOpen, CalendarRange, Check, ChevronLeft, ChevronRight, FileText, Layers, MessageSquare, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/*
 * Auto-playing capability list, after Coupa's "Take a peek at our solutions":
 * each item holds for 7 s while a 2 px bar fills linearly, the open panel
 * expands over 0.5 s, and the visual on the right cross-fades over 0.7 s.
 */

const railIcons = [Layers, CalendarRange, BookOpen, FileText, MessageSquare];

const items = [
  {
    title: "Compare past contracts",
    body: "PRISM finds past procurements with a similar scope and method, and shows where the comparison is weak.",
    href: "#example",
    link: "Try the comparison",
    card: "Comparable records",
    steps: ["Describe the scope and method", "Find similar packages", "Filter to the same country", "Flag weak comparisons", "Keep the cited records"],
    result: "Records ready to cite",
  },
  {
    title: "Procurement timeline",
    body: "Check a proposed schedule against the range seen on similar procurements, phase by phase.",
    href: "#procurement-timeline",
    link: "Test a timeline",
    card: "Timeline check",
    steps: ["Enter the proposed months", "Compare with the historical range", "Split into procurement phases", "Spot phases at risk of delay", "Note the reason for the plan"],
    result: "Schedule checked",
  },
  {
    title: "Review lessons from past projects",
    body: "Read the passages from project reports that matter for this package, and choose which lessons apply.",
    href: "/workspace",
    link: "Review lessons in the workspace",
    card: "Lessons",
    steps: ["Search completion reports", "Match lessons to package risks", "Open the exact passage", "Choose what applies", "Add lessons to the brief"],
    result: "Lessons linked",
  },
  {
    title: "Build a planning brief you can check",
    body: "Bring the schedule, records, and lessons into one brief. Every citation opens the evidence behind it.",
    href: "/workspace",
    link: "Build a brief in the workspace",
    card: "Planning brief",
    steps: ["Collect the cited evidence", "Summarize timeline and risks", "Mark open questions", "Share with a named reviewer", "The reviewer decides"],
    result: "Brief ready for review",
  },
  {
    title: "Ask Pixie in plain language",
    body: "Ask about a package or a past project. Pixie, the PRISM assistant, opens the relevant page and cites its sources. It takes no action on your behalf.",
    href: "/workspace?view=chats",
    link: "Ask Pixie",
    card: "Pixie",
    steps: ["Ask a question", "Find the package or record", "Answer with citations", "Open the right page", "Leave the decision to you"],
    result: "Answer with sources",
  },
];

const HOLD_MS = 7000;

export function Capabilities() {
  const [active, setActive] = useState(0);
  const [cycle, setCycle] = useState(0);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [reduced, setReduced] = useState(false);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(motion.matches);
    sync();
    motion.addEventListener("change", sync);
    const seen = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: .35 });
    if (section.current) seen.observe(section.current);
    return () => {
      motion.removeEventListener("change", sync);
      seen.disconnect();
    };
  }, []);

  const autoplay = !paused && !reduced;
  const running = autoplay && inView;
  const go = (index: number) => {
    setActive((index + items.length) % items.length);
    setCycle((value) => value + 1);
  };

  return (
    <section className="capabilities" ref={section} aria-labelledby="capabilities-title" data-running={running || undefined}>
      <div className="wrap">
        <h2 id="capabilities-title">See PRISM at each step of planning</h2>
        <div className="capabilities-grid">
          <div>
            <ul className="capabilities-list">
              {items.map((item, index) => {
                const open = index === active;
                return (
                  <li key={item.title} data-open={open || undefined}>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={`capability-${index}`}
                      onClick={() => go(index)}
                    >
                      {item.title}
                    </button>
                    <div className="capabilities-panel" id={`capability-${index}`} role="region" aria-label={item.title}>
                      <div>
                        <p>{item.body}</p>
                        <a href={item.href} tabIndex={open ? undefined : -1}>{item.link} <ArrowRight aria-hidden="true" /></a>
                      </div>
                    </div>
                    {open && autoplay && (
                      <span
                        key={cycle}
                        className="capabilities-progress"
                        style={{ animationDuration: `${HOLD_MS}ms` }}
                        onAnimationEnd={() => go(active + 1)}
                        aria-hidden="true"
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="capabilities-controls">
              <button type="button" onClick={() => go(active - 1)} aria-label="Previous step"><ChevronLeft aria-hidden="true" /></button>
              {!reduced && (
                <button type="button" onClick={() => setPaused((value) => !value)} aria-label={paused ? "Play autoplay" : "Pause autoplay"}>
                  {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                </button>
              )}
              <button type="button" onClick={() => go(active + 1)} aria-label="Next step"><ChevronRight aria-hidden="true" /></button>
              <span aria-live="polite">{reduced ? `Step ${active + 1} of ${items.length}` : autoplay ? "Auto-playing" : "Paused"}</span>
            </div>
          </div>

          <div className="capabilities-stage" aria-hidden="true">
            {/* A Precoro-style product window: title bar, a rail, a tab per step. */}
            <div className="capabilities-window">
              <div className="capabilities-window-bar"><span /><span /><span /><em>PRISM workspace</em></div>
              <div className="capabilities-window-body">
                <div className="capabilities-rail">
                  {railIcons.map((Icon, index) => <span key={index} data-active={index === active || undefined}><Icon /></span>)}
                </div>
                <div className="capabilities-screen">
                  <div className="capabilities-tabs">
                    {items.map((item, index) => <span key={item.card} data-active={index === active || undefined}>{item.card}</span>)}
                  </div>
                  <div className="capabilities-visuals">
            {items.map((item, index) => (
              <div className="capabilities-visual" key={item.title} data-active={index === active || undefined}>
                <div className="capabilities-card" key={index === active ? cycle : "idle"}>
                  <p className="capabilities-card-label">{item.card} · Illustrative</p>
                  <ol>
                    {item.steps.map((step, stepIndex) => (
                      <li key={step} style={{ animationDelay: `${300 + stepIndex * 950}ms` }}>
                        <span className="capabilities-dot"><Check /></span>
                        {step}
                      </li>
                    ))}
                  </ol>
                  <p className="capabilities-result" style={{ animationDelay: `${300 + item.steps.length * 950}ms` }}>
                    <Check /> {item.result}
                  </p>
                </div>
              </div>
            ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
