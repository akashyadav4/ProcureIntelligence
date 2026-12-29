import type { ReactNode } from "react";
import { Suspense } from "react";
import { WorkspaceMenu } from "@/app/workspace/navigation/workspace-menu";
import { SiteHeader } from "@/components/landing/site-shell";
import styles from "./shared/spaces.module.css";

/** The frame of the pages built from the wireframe: the PRISM bar, the menu of My Workspace on its own pages, and the page. */
export default function SpacesLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.shell} data-colors="wb">
      <SiteHeader />
      <div className={styles.frame}>
        <WorkspaceMenu />
        <main id="main" className={styles.main}>
          <Suspense fallback={<p role="status" className={styles.muted}>Loading…</p>}>{children}</Suspense>
        </main>
      </div>
    </div>
  );
}
