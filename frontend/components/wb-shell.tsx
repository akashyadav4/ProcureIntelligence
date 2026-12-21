import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The navy bar that carries the World Bank Group logo and the Prism wordmark (DESIGN.md sections 5 and 9).
 * The logo is the World Bank Group artwork recoloured for a dark ground (white text, light-blue globe), with no background of its own.
 */
export function WbBar({ href = "/", context, children }: { href?: string; context?: ReactNode; children?: ReactNode }) {
  return (
    <header className="wb-bar">
      <Link className="wb-bar-brand" href={href} aria-label="WBG PRISM home">
        {/* eslint-disable-next-line @next/next/no-img-element -- the logo is an SVG file served as it is */}
        <img className="wb-bar-logo" src="/prism/world-bank-group-logo-on-dark.svg" alt="World Bank Group logo" width={172} height={34} />
        <span className="wb-bar-divider" aria-hidden="true" />
        <span className="wb-bar-wordmark">WBG PRISM</span>
      </Link>
      {context && <span className="wb-bar-context">{context}</span>}
      {children && <div className="wb-bar-actions">{children}</div>}
    </header>
  );
}
