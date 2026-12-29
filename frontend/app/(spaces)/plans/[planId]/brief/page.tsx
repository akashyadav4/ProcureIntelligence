import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanBrief } from "../../plan-brief";

export const metadata: Metadata = { title: "Planning brief | PRISM" };

export default function Page({ params }: { params: Promise<{ planId: string }> }) {
  return <Suspense>{params.then(({ planId }) => <PlanBrief planId={planId} />)}</Suspense>;
}
