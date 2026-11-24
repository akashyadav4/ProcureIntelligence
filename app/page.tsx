import { Faq } from "@/components/landing/faq";
import { Hero } from "@/components/landing/hero";
import { SiteFooter, SiteHeader } from "@/components/landing/site-shell";
import { Workflow } from "@/components/landing/workflow";
import "@/components/landing/evidence-journey.css";
import "./motion.css";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Hero />
        <Workflow />
        <Faq />
      </main>
      <SiteFooter />
    </>
  );
}
