import { AdminOnly } from "@/components/auth";
import { DebugView } from "@/components/debug/debug-view";

/** The Debugging tab: one document through the pipeline, stage by stage, in a sandbox (design:
 * backend/docs/debug-pipeline-design.md). */
export default function DebugPage() {
  return (
    <AdminOnly>
      <DebugView />
    </AdminOnly>
  );
}
