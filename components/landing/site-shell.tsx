import Link from "next/link";
import { PrismMark } from "@/components/prism-mark";
import { HeroPicker } from "./hero-picker";

const featureLinks = [
  ["example", "Comparisons"],
  ["procurement-timeline", "Timelines"],
  ["project-lessons", "Lessons"],
  ["planning-brief", "Planning brief"],
];

function Brand() {
  return <Link className="brand" href="/" aria-label="PRISM home"><PrismMark /> PRISM</Link>;
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">Skip to content</a>
      <div className="site-navigation">
        <nav className="wrap site-nav" aria-label="Main navigation">
          <Link className="site-nav-home" href="/">PRISM home</Link>
          <ul className="site-nav-features">
            {featureLinks.map(([id, label]) => (
              <li key={id}><a href={`/#${id}`}>{label}</a></li>
            ))}
          </ul>
          <HeroPicker />
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="wrap footer-inner">
      <Brand />
      <span>Procurement Risk, Intelligence &amp; Strategic Management</span>
    </footer>
  );
}
