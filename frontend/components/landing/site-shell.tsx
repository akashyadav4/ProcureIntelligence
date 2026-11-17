import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PrismMark } from "@/components/prism-mark";
import { Button } from "@/components/ui/button";

function Brand() {
  return <Link className="brand" href="/" aria-label="PRISM home"><PrismMark /> PRISM</Link>;
}

function ExampleLink() {
  return <Button asChild><a href="#example">Explore the example <ArrowRight aria-hidden="true" /></a></Button>;
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">Skip to content</a>
      <div className="wrap header-inner">
        <Brand />
        <span className="staff-label">World Bank staff concept</span>
        <nav className="site-nav" aria-label="Main navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#evidence">Evidence</a>
          <a href="#pilot">The pilot</a>
        </nav>
        <ExampleLink />
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="wrap footer-inner">
      <Brand />
      <span>Procurement Risk, Intelligence &amp; Strategic Management</span>
      <span>Product concept · Illustrative data</span>
    </footer>
  );
}
