import { Suspense } from "react";
import { AdminOnly } from "@/components/auth";
import { PageHeading } from "@/components/page-heading";
import { ConfigView } from "./config-view";

/** The admin Settings area: one header and one ConfigView for every section, so what is typed but not saved survives moving between
 * sections. The sidebar lists the sections; each is its own address (/config is Accounts, /config/models, /config/search ...) and
 * ConfigView shows the one the address names. The pages themselves render nothing. */
export default function ConfigLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHeading />
      <AdminOnly>
        <Suspense fallback={null}>
          <ConfigView />
        </Suspense>
      </AdminOnly>
      {children}
    </>
  );
}
