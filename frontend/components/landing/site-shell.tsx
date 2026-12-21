import type { ReactNode } from "react";
import { WbBar } from "@/components/wb-shell";
import { SiteAccount } from "./site-account";
import { SiteNavigation } from "./site-navigation";

export function SiteHeader({ children, skipTo = "#main" }: { children?: ReactNode; skipTo?: string }) {
  return (
    <div className="site-header">
      <a className="skip-link" href={skipTo}>Skip to content</a>
      <WbBar>
        <nav className="site-nav-menu-wrap" aria-label="Main navigation">
          <SiteNavigation />
        </nav>
        <div className="site-nav-action">
          {children}
          <SiteAccount />
        </div>
      </WbBar>
    </div>
  );
}

// The World Bank Group institutions, as on the other World Bank Group sites.
const institutions = [
  { name: "IBRD", href: "https://www.worldbank.org/ibrd" },
  { name: "IDA", href: "https://www.worldbank.org/ida/" },
  { name: "IFC", href: "https://www.ifc.org/" },
  { name: "MIGA", href: "https://www.miga.org/" },
  { name: "ICSID", href: "https://icsid.worldbank.org/" },
];

/** The foot of the landing page: the logo, the five institutions and the copyright line, on a black bar. */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap site-footer-inner">
        <div className="site-footer-brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- the logo is an SVG file served as it is */}
          <img className="site-footer-logo" src="/prism/world-bank-group-logo-on-dark.svg" alt="World Bank Group" width={172} height={34} />
          <span className="site-footer-divider" aria-hidden="true" />
          <ul className="site-footer-links" aria-label="World Bank Group institutions">
            {institutions.map(({ name, href }) => (
              <li key={name}><a href={href} target="_blank" rel="noreferrer">{name}</a></li>
            ))}
          </ul>
        </div>
        <p className="site-footer-copy">© 2026 The World Bank Group, All Rights Reserved.</p>
      </div>
    </footer>
  );
}
