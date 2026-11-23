import { WorkspaceCompanion } from "./workspace-companion";

export function WorkspaceLoading() {
  return (<>
    <div className="workspace-loading-shell" role="status" aria-label="Loading workspace">
      <span className="sr-only">Loading workspace…</span>
      <div className="workspace-loading-sidebar" aria-hidden="true" />
      <div className="workspace-loading-content" aria-hidden="true">
        <div className="workspace-loading-heading" />
        <div className="workspace-loading-cards"><div /><div /><div /></div>
      </div>
    </div>
    <WorkspaceCompanion />
  </>);
}
