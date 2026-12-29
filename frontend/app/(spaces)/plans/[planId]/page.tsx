import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanOverview } from "../plan-overview";

export const metadata: Metadata = { title: "Plan | PRISM" };

export default function Page({ params }: { params: Promise<{ planId: string }> }) {
  return <Suspense>{params.then(({ planId }) => <PlanOverview planId={planId} />)}</Suspense>;
}
