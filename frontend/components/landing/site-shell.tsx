import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PrismMark } from "@/components/prism-mark";
import { SiteNavigation } from "./site-navigation";

function Brand() {
  return <Link className="brand" href="/" aria-label="PRISM home"><PrismMark /> PRISM</Link>;
}

export function SiteHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">Skip to content</a>
      <nav className="wrap site-nav" aria-label="Main navigation">
        <Brand />
        <SiteNavigation />
        <div className="site-nav-action">
          {children ?? (
            <Link className="site-nav-workspace" href="/workspace">
              Workspace <ArrowUpRight aria-hidden="true" />
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <Brand />
        <span>Procurement Risk, Intelligence &amp; Strategic Management</span>
        <a href="#faq">FAQs <ArrowUpRight aria-hidden="true" /></a>
      </div>
    </footer>
  );
}
