import type { Metadata } from "next";
import { NewReport } from "../../new-report";

export const metadata: Metadata = { title: "New report | PRISM" };

export default function Page() {
  return <NewReport />;
}
