import { ArrowDown, ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { HeroEvidence } from "./hero-evidence";
import "./hero.css";

export function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-title" data-enter>
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <Image
            className="hero-world-bank"
            src="/prism/world-bank-ddg.svg"
            alt="World Bank Group, Development Data Group"
            width={1715}
            height={370}
            unoptimized
          />
          <h1 id="hero-title">Procurement planning <span>with evidence.</span></h1>
          <p>Compare past contracts, test a proposed timeline, and build a planning brief with sources you can check.</p>
          <div className="hero-actions">
            <Button asChild>
              <Link href="/workspace">Open workspace <ArrowUpRight aria-hidden="true" /></Link>
            </Button>
            <a className="hero-example-link" href="#example">
              Try the demo <ArrowDown aria-hidden="true" />
            </a>
          </div>
        </div>
        <HeroEvidence />
      </div>
    </section>
  );
}
