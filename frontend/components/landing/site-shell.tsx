import type { ReactNode } from "react";
import { WbBar, WbFooter } from "@/components/wb-shell";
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

export function SiteFooter() {
  return (
    <WbFooter>
      <a href="#faq">Questions about Prism</a>
      <p className="wb-footer-credit">
        Photos from Wikimedia Commons:{" "}
        <a href="https://commons.wikimedia.org/wiki/File:Construction_of_new_roads._Giriama_-_panoramio.jpg">new roads, Giriama</a> (Panoramio, CC BY 3.0);{" "}
        <a href="https://commons.wikimedia.org/wiki/File:Construction_of_a_pedestrians_cross_way_at_Kenyatta_University.JPG">footbridge, Kenyatta University</a> (Stephenwanjau, CC BY-SA 3.0);{" "}
        <a href="https://commons.wikimedia.org/wiki/File:Flyover_bridge_construction,_Port_Harcourt_Nigeria_02.jpg">flyover, Port Harcourt 02</a> and{" "}
        <a href="https://commons.wikimedia.org/wiki/File:Flyover_bridge_construction,_Port_Harcourt_Nigeria_04.jpg">04</a> (Ossytony0107, CC BY-SA 4.0);{" "}
        <a href="https://commons.wikimedia.org/wiki/File:Bridge_Construction_workers.jpg">bridge construction workers</a> (BABINLATA, CC BY-SA 4.0).
      </p>
    </WbFooter>
  );
}
