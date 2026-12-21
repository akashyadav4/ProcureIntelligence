import { Capabilities } from "@/components/landing/capabilities";
import { Closing } from "@/components/landing/closing";
import { Explore } from "@/components/landing/explore";
import { Faq } from "@/components/landing/faq";
import { Hero } from "@/components/landing/hero";
import { Principles } from "@/components/landing/principles";
import { RecordTicker } from "@/components/landing/record-ticker";
import { SiteFooter, SiteHeader } from "@/components/landing/site-shell";
import { Workflow } from "@/components/landing/workflow";
import "@/components/landing/evidence-journey.css";
import "@/components/landing/sections.css";
import "./motion.css";
import "@/components/landing/nexus.css";

export default function Home() {
  return (
    <div className="prism-landing">
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        <Hero />
        <Capabilities />
        <RecordTicker />
        <Workflow />
        <Principles />
        <Explore />
        <Faq />
        <Closing />
      </main>
      <SiteFooter />
    </div>
  );
}
