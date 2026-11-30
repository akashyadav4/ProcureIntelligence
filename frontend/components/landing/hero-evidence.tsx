import { ArrowUpRight, FileText } from "lucide-react";
import Image from "next/image";
import { maxDuration, samples } from "./package-demo-data";

export function HeroEvidence() {
  const { count, start, end } = samples.all;

  return (
    <div className="hero-evidence">
      <Image
        src="/prism/riverbend-bridge.webp"
        alt=""
        fill
        preload
        sizes="(max-width: 820px) 90vw, (max-width: 1360px) 48vw, 640px"
      />
      <a className="hero-preview" href="#procurement-timeline">
        <div className="hero-preview-heading">
          <span className="hero-preview-icon"><FileText aria-hidden="true" /></span>
          <div><span>Sample package</span><strong>Riverbend crossing</strong></div>
          <ArrowUpRight aria-hidden="true" />
        </div>
        <dl className="hero-preview-data">
          <div><dt>Historical range</dt><dd>{start}–{end} months</dd></div>
          <div><dt>Comparable packages</dt><dd>{count}</dd></div>
        </dl>
        <div className="hero-preview-track" aria-hidden="true">
          <span data-evidence-shape="record" style={{ left: `${start / maxDuration * 100}%`, width: `${(end - start) / maxDuration * 100}%` }} />
        </div>
      </a>
    </div>
  );
}
