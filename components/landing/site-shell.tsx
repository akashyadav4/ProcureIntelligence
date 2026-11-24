import "@fontsource-variable/inter";
import Link from "next/link";
import { PrismMark } from "@/components/prism-mark";
import { HeroPicker } from "./hero-picker";

const featureLinks = [
  ["project-lessons", "Lessons"],
  ["planning-brief", "Planning brief"],
  ["procurement-timeline", "Timelines"],
  ["example", "Comparisons"],
];

function Brand() {
  return <Link className="brand" href="/" aria-label="PRISM home"><PrismMark /> PRISM</Link>;
}

/** The header logo: a light ray enters the prism and leaves as coloured rays. */
function RefractionMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 34 24" fill="none" strokeLinecap="round">
      <path d="M14 3 4 21h20z" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M1 14.5 10.5 13 17.5 12" stroke="#fff" strokeWidth="1.4" />
      <path d="m19.5 11.5 12-5" stroke="#7cc8f5" strokeWidth="1.4" />
      <path d="m19.5 12 12-2" stroke="#62d0e6" strokeWidth="1.4" />
      <path d="m19.5 12.5 12 1" stroke="#f4d35e" strokeWidth="1.4" />
      <path d="m19.5 13 12 4" stroke="#f39a4f" strokeWidth="1.4" />
    </svg>
  );
}

/** The site header. `heroPicker` adds the menu for comparing hero designs (the /hero pages only). */
export function SiteHeader({ heroPicker = false }: { heroPicker?: boolean }) {
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">Skip to content</a>
      <div className="site-navigation">
        <nav className="wrap site-nav" aria-label="Main navigation">
          <Link className="site-nav-home" href="/" aria-label="WBG PRISM home">
            <RefractionMark />
            <span><span className="site-nav-wbg">WBG</span> PRISM</span>
          </Link>
          <ul className="site-nav-features">
            {featureLinks.map(([id, label]) => (
              <li key={id}><a href={`/#${id}`}>{label}</a></li>
            ))}
          </ul>
          {heroPicker && <HeroPicker />}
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
