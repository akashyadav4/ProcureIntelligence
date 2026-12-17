import { ArrowDown, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { PrismGather } from "./prism-gather";
import "./hero.css";

export function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <h1 id="hero-title">
            <span>Procurement Risk,</span> <span>Intelligence &amp; Strategic</span> <span>Management</span>
          </h1>
          <p className="hero-tagline">Faster delivery, better decisions and institutional learning</p>
          <p>World Bank procurement records and lessons learned, with every source cited and every decision reviewed by a named specialist.</p>
          <div className="hero-actions">
            <Link className="hero-cta" href="/workspace">Open the workspace <ArrowUpRight aria-hidden="true" /></Link>
            <a className="hero-cta hero-cta-ghost" href="#example">See how it works <ArrowDown aria-hidden="true" /></a>
          </div>
        </div>
        <PrismGather />
      </div>
    </section>
  );
}
