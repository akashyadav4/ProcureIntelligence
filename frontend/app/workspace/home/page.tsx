import type { Metadata } from "next";
import { WorkspacePageBody } from "../workspace-page";

export const metadata: Metadata = { title: "Home | PRISM" };

export default function WorkspaceHomePage() {
  return <WorkspacePageBody home />;
}
