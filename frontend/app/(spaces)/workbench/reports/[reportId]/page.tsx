import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportPage } from "../../report-page";

export const metadata: Metadata = { title: "Report | PRISM" };

export default function Page({ params }: { params: Promise<{ reportId: string }> }) {
  return <Suspense>{params.then(({ reportId }) => <ReportPage key={reportId} id={reportId} />)}</Suspense>;
}
