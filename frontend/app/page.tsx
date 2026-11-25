import { EvidenceJourney } from "@/components/landing/evidence-journey";
import { Faq } from "@/components/landing/faq";
import { Hero } from "@/components/landing/hero";
import { SiteFooter, SiteHeader } from "@/components/landing/site-shell";
import { Workflow } from "@/components/landing/workflow";
import "./motion.css";

export default function Home() {
  return (
    <div className="prism-landing">
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        <Hero />
        <Workflow />
        <EvidenceJourney />
        <Faq />
      </main>
      <SiteFooter />
    </div>
  );
}
