import { Source_Serif_4 } from "next/font/google";
import Link from "next/link";

/* The serif is loaded here only, for the closing headline. */
const serif = Source_Serif_4({
  subsets: ["latin"],
  weight: ["400"],
  display: "swap",
  variable: "--font-prism-serif",
});

/* A centred closing band on flat navy: one serif line, one paragraph, and two
   square buttons, a solid one for the workspace and an outlined one for Pixie. */
export function Closing() {
  return (
    <section className={`closing ${serif.variable}`} aria-labelledby="closing-title">
      <div className="wrap closing-inner">
        <h2 id="closing-title">The procurement software that multiplies your team’s impact</h2>
        <p>
          Plan each package with past contracts, real timelines and lessons from completed projects. Every figure
          links to the record it came from, and a named specialist makes the call.
        </p>
        <div className="closing-actions">
          <Link className="closing-cta" href="/workspace">Open the workspace</Link>
          <Link className="closing-cta closing-cta-ghost" href="/workspace?view=chats">Ask Pixie a question</Link>
        </div>
      </div>
    </section>
  );
}
