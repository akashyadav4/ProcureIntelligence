import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { planSteps } from "@/app/workspace/planning/plan-data";
import { PlanPhase } from "../../plan-phase";

export const metadata: Metadata = { title: "Plan | PRISM" };

type Params = { params: Promise<{ planId: string; phase: string }> };

async function Phase({ params }: Params) {
  const { planId, phase } = await params;
  const step = planSteps.find((item) => item === phase);
  if (!step) notFound();
  return <PlanPhase key={`${planId}/${step}`} planId={planId} phase={step} />;
}

export default function PhasePage(props: Params) {
  return <Suspense><Phase {...props} /></Suspense>;
}
