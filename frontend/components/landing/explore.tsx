import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

/* Photographs are stand-ins from Wikimedia Commons (credited in the footer) until
   the team has its own project photographs; the Riverbend bridge is Prism's own. */
type Entry = { tag: string; title: string; href: string; image: string };

const tryIt: Entry[] = [
  { tag: "Workspace · Sample plan", title: "Open the Rural roads sample plan", href: "/workspace", image: "/prism/explore/road-giriama.jpg" },
  { tag: "Workspace · Pixie", title: "Ask Pixie about a package or a past project", href: "/workspace?view=chats", image: "/prism/explore/footbridge-kenyatta.jpg" },
  { tag: "Walkthrough · Riverbend", title: "Follow the evidence from past projects to a new bridge", href: "/hero/landscape-memory", image: "/prism/riverbend-bridge.webp" },
];

const learn: Entry[] = [
  { tag: "Example · Comparisons", title: "Compare past contracts with a similar scope", href: "#example", image: "/prism/explore/flyover-beams.jpg" },
  { tag: "Example · Timelines", title: "Assess a proposed timeline against comparable procurements", href: "#procurement-timeline", image: "/prism/explore/flyover-crane.jpg" },
  { tag: "Questions · Answers", title: "Answers on data sources, access and accountability", href: "#faq", image: "/prism/explore/bridge-workers.jpg" },
];

function Column({ title, href, more, entries }: { title: string; href: string; more: string; entries: Entry[] }) {
  return (
    <div className="explore-column">
      <div className="explore-heading">
        <h3>{title}</h3>
        <Link href={href}>{more} <ArrowRight aria-hidden="true" /></Link>
      </div>
      <ul>
        {entries.map(({ tag, title: label, href: target, image }) => (
          <li key={label}>
            <Link href={target}>
              <span className="explore-thumb">
                <Image src={image} alt="" fill sizes="(max-width: 34rem) 88px, 140px" />
              </span>
              <span>
                <span className="explore-tag">{tag}</span>
                <span className="explore-title">{label}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Explore() {
  return (
    <section className="explore" aria-labelledby="explore-title">
      <div className="wrap">
        <h2 id="explore-title">Start exploring Prism</h2>
        <div className="explore-grid">
          <Column title="Try it yourself" href="/workspace" more="Open workspace" entries={tryIt} />
          <Column title="See how it works" href="#example" more="See the examples" entries={learn} />
        </div>
      </div>
    </section>
  );
}
