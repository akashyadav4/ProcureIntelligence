import { EvidenceJourney } from "@/components/landing/evidence-journey";
import { Faq } from "@/components/landing/faq";
import { Hero } from "@/components/landing/hero";
import { SiteFooter, SiteHeader } from "@/components/landing/site-shell";
import { Workflow } from "@/components/landing/workflow";
import "./motion.css";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Hero />
        <Workflow />
        <EvidenceJourney />
        <Faq />
      </main>
      <SiteFooter />
    </>
  );
}
