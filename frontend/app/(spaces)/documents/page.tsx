import type { Metadata } from "next";
import { Documents } from "./documents";

export const metadata: Metadata = { title: "Documents | PRISM" };

export default function Page() {
  return <Documents />;
}
