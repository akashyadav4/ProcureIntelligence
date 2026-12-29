import { Suspense } from "react";
import { SiteHeader } from "@/components/landing/site-shell";
import { WorkspaceLoading } from "./workspace-loading";
import { Workspace } from "./workspace";
import "./workspace.css";
import "./pixie/chat.css";

/** The page body shared by /workspace and /portfolio: the WBG Prism bar and the workspace. */
export function WorkspacePageBody({ home = false }: { home?: boolean }) {
  return (
    <div className="workspace" data-colors={home ? undefined : "wb"}>
      <SiteHeader skipTo="#workspace-main" />
      <Suspense fallback={<WorkspaceLoading />}>
        <Workspace home={home} />
      </Suspense>
    </div>
  );
}
