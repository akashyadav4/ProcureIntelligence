"use client";

import { ArrowRight, FileText, Link2 } from "lucide-react";
import { useState } from "react";

export function Evidence() {
  const [tracing, setTracing] = useState(false);

  return (
    <section id="evidence" className="landing-section evidence" aria-labelledby="evidence-title">
      <div className="wrap">
        <h2 id="evidence-title">See the source behind the advice.</h2>
        <p className="section-copy">Open a citation to read the exact record or passage behind a statement.</p>
        <div className="evidence-grid" data-tracing={tracing}>
          <article className="document-card">
            <div className="document-heading"><FileText aria-hidden="true" /> Sample completion report</div>
            <div className="source-meta">[L1] · Page 18 · Fictional source passage</div>
            <h3>Lesson from project completion</h3>
            <p>The project team identified a step that could reduce changes during bidding.</p>
            <blockquote>Complete design reviews before issuing bidding documents.</blockquote>
          </article>
          <span className="evidence-arrow" aria-hidden="true"><ArrowRight /></span>
          <article className="document-card">
            <div className="document-heading"><FileText aria-hidden="true" /> Planning brief excerpt</div>
            <div className="source-meta"><span className="badge badge-success">AI draft</span></div>
            <h3 className="excerpt-title">Confirm design readiness before tender.</h3>
            <button
              className="citation evidence-citation"
              type="button"
              aria-expanded={tracing}
              aria-controls="citation-context"
              onClick={() => setTracing(!tracing)}
            >
              <Link2 aria-hidden="true" /> [L1] Sample completion report · p. 18
            </button>
            <div className="citation-context" id="citation-context" hidden={!tracing}>
              <p>The source calls for design reviews before bidding. The draft turns that lesson into a check for this package.</p>
            </div>
            <p className="source-meta">Specialist review required</p>
          </article>
        </div>
      </div>
    </section>
  );
}
