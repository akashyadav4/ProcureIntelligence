import type { Metadata } from "next";
import { Suspense } from "react";
import { RunResult } from "../run-result";

export const metadata: Metadata = { title: "Test result | PRISM" };

export default function Page({ params }: { params: Promise<{ runId: string }> }) {
  return <Suspense>{params.then(({ runId }) => <RunResult key={runId} id={runId} />)}</Suspense>;
}
