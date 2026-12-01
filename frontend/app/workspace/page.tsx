import type { Metadata } from "next";
import { Suspense } from "react";
import { WorkspaceLoading } from "./workspace-loading";
import { Workspace } from "./workspace";
import "./workspace.css";
import "./pixie/chat.css";

export const metadata: Metadata = { title: "Workspace | PRISM" };

export default function WorkspacePage() {
  return (
    <div className="workspace">
      <a className="skip-link" href="#workspace-main">Skip to content</a>
      <Suspense fallback={<WorkspaceLoading />}>
        <Workspace />
      </Suspense>
    </div>
  );
}
