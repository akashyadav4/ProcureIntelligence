import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import { Explore } from "./explore";
import { exploreStyles } from "./explore-styles";

export const metadata: Metadata = { title: "Explore | PRISM" };

export default function Page() {
  return <>
    {/* Keep the layout available if the browser keeps an older stylesheet after a dev update. */}
    <style data-explore-layout>{exploreStyles}</style>
    <Explore />
  </>;
}
