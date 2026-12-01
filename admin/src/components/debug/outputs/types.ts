import type { DebugRun, DebugStage } from "@/lib/api/debug";

/** What every stage's output viewer receives. */
export interface OutputProps {
  run: DebugRun;
  stage: DebugStage;
}
