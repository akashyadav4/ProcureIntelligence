import type { Metadata } from "next";
import { Reports } from "../reports";

export const metadata: Metadata = { title: "Reports | PRISM" };

export default function Page() {
  return <Reports />;
}
