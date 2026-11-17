import { PackageDemo } from "./package-demo";

export function Timeline() {
  return (
    <section id="example" className="landing-section timeline-section" aria-labelledby="timeline-title">
      <div className="wrap">
        <h2 id="timeline-title">Benchmark procurement timelines</h2>
        <p className="section-copy">Compare a planned schedule with similar procurements. Change the sample to see how the range and the strength of the evidence change.</p>
        <PackageDemo />
      </div>
    </section>
  );
}
