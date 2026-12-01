import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { concepts, type Concept } from "@/components/hero/concepts";
import { HeroScene } from "@/components/hero/hero-scene";
import { HeroPicker } from "@/components/landing/hero-picker";
import { SiteHeader } from "@/components/landing/site-shell";

export const metadata: Metadata = { title: "Hero section | PRISM" };

export function generateStaticParams() {
  return [{ variant: [] }, ...Object.keys(concepts).map((id) => ({ variant: [id] }))];
}

export default async function HeroPage({ params }: PageProps<"/hero/[[...variant]]">) {
  const { variant = [] } = await params;
  const concept = variant[0] ?? "signal";
  if (variant.length > 1 || !Object.hasOwn(concepts, concept)) notFound();

  return (
    <>
      <SiteHeader>
        <HeroPicker />
      </SiteHeader>
      <main id="main">
        <HeroScene key={concept} concept={concept as Concept} />
      </main>
    </>
  );
}
