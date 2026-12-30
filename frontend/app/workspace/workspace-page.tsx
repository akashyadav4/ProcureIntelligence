import { Suspense } from "react";
import { SiteHeader } from "@/components/landing/site-shell";
import { WorkspaceLoading } from "./workspace-loading";
import { Workspace } from "./workspace";
import "./workspace.css";
import "./pixie/chat.css";

export function WorkspacePageBody() {
  return (
    <div className="workspace" data-colors="wb">
      <SiteHeader skipTo="#workspace-main" />
      <Suspense fallback={<WorkspaceLoading />}>
        <Workspace />
      </Suspense>
    </div>
  );
}
