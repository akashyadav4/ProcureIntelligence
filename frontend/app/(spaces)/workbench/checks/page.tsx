import type { Metadata } from "next";
import { Checks } from "../checks";

export const metadata: Metadata = { title: "Data checks | PRISM" };

export default function Page() {
  return <Checks />;
}
