import type { Metadata } from "next";
import { WorkspacePageBody } from "@/app/workspace/workspace-page";

export const metadata: Metadata = { title: "Portfolio | PRISM" };

export default function PortfolioPage() {
  return <WorkspacePageBody home />;
}
