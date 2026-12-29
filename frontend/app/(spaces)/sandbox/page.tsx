import type { Metadata } from "next";
import { Sandbox } from "./sandbox";

export const metadata: Metadata = { title: "Simulation sandbox | PRISM" };

export default function Page() {
  return <Sandbox />;
}
