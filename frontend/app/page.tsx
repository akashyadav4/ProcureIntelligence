import { Evidence } from "@/components/landing/evidence";
import { Faq } from "@/components/landing/faq";
import { Hero } from "@/components/landing/hero";
import { Review } from "@/components/landing/review";
import { SiteFooter, SiteHeader } from "@/components/landing/site-shell";
import { Timeline } from "@/components/landing/timeline";
import { Workflow } from "@/components/landing/workflow";
import "./landing.css";
import "./motion.css";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Hero />
        <Workflow />
        <Timeline />
        <Evidence />
        <Review />
        <Faq />
      </main>
      <SiteFooter />
    </>
  );
}
