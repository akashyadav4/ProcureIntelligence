import type { Metadata } from "next";
import { Dashboard } from "./dashboard";

export const metadata: Metadata = { title: "Data Workbench | PRISM" };

export default function Page() {
  return <Dashboard />;
}
