import { Suspense } from "react";
import { AdminOnly } from "@/components/auth";
import { ConfigView } from "./config-view";

/** The admin Settings area: one header and one ConfigView for every section, so what is typed but not saved survives moving between
 * sections. The sidebar lists the sections; each is its own address (/config is Accounts, /config/models, /config/search ...) and
 * ConfigView shows the one the address names. The pages themselves render nothing. */
export default function ConfigLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mb-8 border-b border-line pb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-2 text-ink-muted">Accounts, models and search. A saved setting applies to the next request and stays after a restart; API keys are write-only: save one on the Models page or put it in the environment, and it is never shown again.</p>
      </div>
      <AdminOnly>
        <Suspense fallback={null}>
          <ConfigView />
        </Suspense>
      </AdminOnly>
      {children}
    </>
  );
}
