"use client";

import { useEffect, useRef, useState } from "react";

export function HeroEvidence() {
  const figure = useRef<HTMLElement>(null);
  const [assembled, setAssembled] = useState(false);

  useEffect(() => {
    const element = figure.current;
    if (!element) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setAssembled(true);
      observer.disconnect();
    }, { threshold: .3 });

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <figure
      ref={figure}
      className="hero-evidence"
      data-assembled={assembled}
      role="img"
      aria-label="Lines from a procurement record and project report form the deck, truss, and supports of a bridge drawing."
    >
      <div className="hero-sheet hero-sheet-record" aria-hidden="true">
        <span className="hero-sheet-label">Procurement record <sup>D1</sup></span>
        <div className="hero-record-grid">
          {Array.from({ length: 4 }, (_, index) => <span key={index} data-evidence-shape="record" />)}
        </div>
      </div>
      <div className="hero-sheet hero-sheet-report" aria-hidden="true">
        <span className="hero-sheet-label">Project report <sup>L1</sup></span>
        <div className="hero-report-lines" />
      </div>
      <div className="hero-sheet hero-sheet-drawing" aria-hidden="true">
        <span className="hero-sheet-label">Engineering drawing</span>
        <div className="hero-drawing">
          <div className="hero-span" />
          <div className="hero-truss">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="hero-truss-bay"><i /><i /></div>
          ))}
        </div>
          <div className="hero-piers" />
          <div className="hero-dimension" />
          <div className="hero-evidence-line"><span>D1</span><span data-source="report">L1</span></div>
        </div>
      </div>
    </figure>
  );
}
