import { FileText, LockKeyhole } from "lucide-react";

const brief = [
  ["Scope", "Water supply works · US$8 million"],
  ["Timeline", "7–11 months · 9-month median [D1]"],
  ["Risks", "Proposed for a later release"],
  ["Lessons", "Confirm design readiness [L1]"],
  ["Plan check", "Proposed for a later release"],
  ["Open points", "Verify the status of design reviews."],
];

export function Review() {
  return (
    <section id="pilot" className="landing-section review" aria-labelledby="review-title">
      <div className="wrap review-grid">
        <div>
          <h2 id="review-title">Specialists decide what goes into STEP.</h2>
          <p className="section-copy">PRISM drafts the brief. A procurement specialist checks the evidence and decides what action to take.</p>
          <p className="step-note"><LockKeyhole aria-hidden="true" /> STEP remains the system of record.</p>
        </div>
        <article className="document-card">
          <div className="document-heading">
            <FileText aria-hidden="true" /> Planning brief
            <span className="badge badge-warning">Awaiting specialist review</span>
          </div>
          <h3>Riverbend water supply works</h3>
          <div className="source-meta">Illustrative example · Works · Request for bids</div>
          <dl className="brief-fields">
            {brief.map(([term, description]) => <div key={term}><dt>{term}</dt><dd>{description}</dd></div>)}
          </dl>
        </article>
      </div>
    </section>
  );
}
