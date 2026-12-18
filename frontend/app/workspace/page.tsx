import type { Metadata } from "next";
import { WorkspacePageBody } from "./workspace-page";

export const metadata: Metadata = { title: "Workspace | PRISM" };

export default function WorkspacePage() {
  return <WorkspacePageBody />;
}
