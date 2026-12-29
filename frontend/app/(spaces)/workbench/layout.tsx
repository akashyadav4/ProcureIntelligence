import type { ReactNode } from "react";
import { WorkbenchFrame } from "./workbench-frame";

export default function WorkbenchLayout({ children }: { children: ReactNode }) {
  return <WorkbenchFrame>{children}</WorkbenchFrame>;
}
