import type { Metadata } from "next";
import { Search } from "./search";

export const metadata: Metadata = { title: "Search | PRISM" };

export default function Page() {
  return <Search />;
}
