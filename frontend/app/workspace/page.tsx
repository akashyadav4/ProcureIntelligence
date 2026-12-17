import type { Metadata } from "next";
import { Suspense } from "react";
import { SiteHeader } from "@/components/landing/site-shell";
import { WorkspaceLoading } from "./workspace-loading";
import { Workspace } from "./workspace";
import "./workspace.css";
import "./pixie/chat.css";

export const metadata: Metadata = { title: "Workspace | PRISM" };

export default function WorkspacePage() {
  return (
    <div className="workspace">
      <SiteHeader skipTo="#workspace-main" />
      <Suspense fallback={<WorkspaceLoading />}>
        <Workspace />
      </Suspense>
    </div>
  );
}
