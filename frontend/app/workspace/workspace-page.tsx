import { Suspense } from "react";
import { SiteHeader } from "@/components/landing/site-shell";
import { WorkspaceLoading } from "./workspace-loading";
import { Workspace } from "./workspace";
import "./workspace.css";
import "./pixie/chat.css";

/** The page body shared by /workspace and /workspace/home: the WBG Prism bar and the workspace. */
export function WorkspacePageBody({ home = false }: { home?: boolean }) {
  return (
    <div className="workspace">
      <SiteHeader skipTo="#workspace-main" />
      <Suspense fallback={<WorkspaceLoading />}>
        <Workspace home={home} />
      </Suspense>
    </div>
  );
}
