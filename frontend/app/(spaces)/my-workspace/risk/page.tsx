import type { Metadata } from "next";
import { Suspense } from "react";
import { RiskPage } from "./risk-page";

export const metadata: Metadata = { title: "Risk | PRISM" };

export default function Page() {
  return <Suspense><RiskPage /></Suspense>;
}
