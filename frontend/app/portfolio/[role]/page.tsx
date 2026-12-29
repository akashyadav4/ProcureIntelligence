import type { Metadata } from "next";
import { notFound } from "next/navigation";
import styles from "@/app/(spaces)/shared/spaces.module.css";
import { SiteHeader } from "@/components/landing/site-shell";
import { PortfolioOverview } from "../portfolio-overview";

export const metadata: Metadata = { title: "Portfolio | PRISM" };

export function generateStaticParams() {
  return [{ role: "ttl" }, { role: "contract-manager" }];
}

export default async function PortfolioRolePage({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (role !== "ttl" && role !== "contract-manager") notFound();
  return (
    <div className={styles.shell}>
      <SiteHeader />
      <PortfolioOverview key={role} view={role === "ttl" ? "ttl" : "contract_manager"} />
    </div>
  );
}
