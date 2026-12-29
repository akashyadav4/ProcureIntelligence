import type { Metadata } from "next";
import { Browse } from "./browse";

export const metadata: Metadata = { title: "Browse | PRISM" };

export default function Page() {
  return <Browse />;
}
