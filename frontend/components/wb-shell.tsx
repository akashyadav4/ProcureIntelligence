import Link from "next/link";
import type { ReactNode } from "react";

/** The disclaimer DESIGN.md section 8 puts on every screen. */
export const disclaimer =
  "Prism is an independent demo built on World Bank open data. It is not a World Bank product, and the World Bank has not reviewed or endorsed it.";

/**
 * The navy bar that carries the World Bank Group logo and the Prism wordmark (DESIGN.md sections 5 and 9).
 * The logo is the World Bank's own white artwork, with the gap between the globe and the name widened, at 125 by 24 px.
 */
export function WbBar({ href = "/", context, children }: { href?: string; context?: ReactNode; children?: ReactNode }) {
  return (
    <header className="wb-bar">
      <Link className="wb-bar-brand" href={href} aria-label="WBG Prism home">
        {/* eslint-disable-next-line @next/next/no-img-element -- the official SVG is served unaltered */}
        <img className="wb-bar-logo" src="/prism/world-bank-logo.svg" alt="World Bank Group logo" width={125} height={24} />
        <span className="wb-bar-divider" aria-hidden="true" />
        <span className="wb-bar-wordmark">WBG Prism</span>
      </Link>
      {context && <span className="wb-bar-context">{context}</span>}
      {children && <div className="wb-bar-actions">{children}</div>}
    </header>
  );
}

export function WbFooter({ children }: { children?: ReactNode }) {
  return (
    <footer className="wb-footer">
      <div className="wb-footer-inner">
        <p>{disclaimer} The World Bank does not guarantee the accuracy of the data.</p>
        {children}
      </div>
    </footer>
  );
}
