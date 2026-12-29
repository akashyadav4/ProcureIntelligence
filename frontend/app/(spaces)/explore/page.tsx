import type { Metadata } from "next";
import { Explore } from "./explore";

export const metadata: Metadata = { title: "Explore | PRISM" };

export default function Page() {
  return <Explore />;
}
