import type { Metadata } from "next";
import { WorkspaceHome } from "./workspace-home";

export const metadata: Metadata = { title: "Overview | PRISM" };

export default function Page() {
  return <WorkspaceHome />;
}
