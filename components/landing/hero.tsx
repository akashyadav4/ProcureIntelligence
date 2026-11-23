import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { PrismIntro } from "@/components/hero/prism-intro";
import { Button } from "@/components/ui/button";
import { HeroEvidence } from "./hero-evidence";
import "./hero.css";

export function Hero() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="wrap hero-inner">
        <div className="hero-copy">
          <Image
            className="hero-world-bank"
            src="/prism/world-bank-ddg.svg"
            alt="World Bank Group — Development Data Group"
            width={1715}
            height={370}
            unoptimized
          />
          <PrismIntro titleId="hero-title" />
          <Button asChild>
            <Link href="/workspace">Open workspace <ArrowRight aria-hidden="true" /></Link>
          </Button>
        </div>
        <HeroEvidence />
      </div>
    </section>
  );
}
