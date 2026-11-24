import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { HeroScene } from "@/components/hero/hero-scene";
import { Button } from "@/components/ui/button";

// The landing page's top section: the "Refraction" design chosen from /hero.
export function Hero() {
  return (
    <HeroScene concept="refraction" controls={false} loop>
      <Button asChild className="concept-action">
        <Link href="/workspace">Open workspace <ArrowRight aria-hidden="true" /></Link>
      </Button>
    </HeroScene>
  );
}
