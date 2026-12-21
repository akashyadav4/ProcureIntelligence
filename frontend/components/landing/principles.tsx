import { FileSearch, Send, ShieldCheck, UserCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";

const principles: Array<{ figure: string; text: string; Icon: LucideIcon; tone: string }> = [
  { figure: "Every claim", text: "links to the record or passage behind it.", Icon: FileSearch, tone: "primary" },
  { figure: "1 person", text: "is named to review each material decision.", Icon: UserCheck, tone: "surface" },
  { figure: "0 messages", text: "are sent on your behalf. PRISM drafts, people decide.", Icon: Send, tone: "deep" },
  { figure: "STEP", text: "stays the system of record. PRISM prepares the brief.", Icon: ShieldCheck, tone: "tint" },
];

export function Principles() {
  return (
    <section className="principles" aria-labelledby="principles-title">
      <div className="wrap">
        <h2 id="principles-title">Made for the specialists who plan every package</h2>
        <ul className="principles-grid">
          {principles.map(({ figure, text, Icon, tone }) => (
            <li key={figure} data-tone={tone}>
              <span className="principles-art" aria-hidden="true"><Icon /></span>
              <div className="principles-body">
                <strong>{figure}</strong>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
