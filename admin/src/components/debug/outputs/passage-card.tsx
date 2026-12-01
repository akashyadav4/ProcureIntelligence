// One passage in the question stages' lists: its number (as in stage 6), where it is from, its kind, and its text,
// with whatever the stage adds (a score, which search found it, kept or rejected).
import type { PassageRef } from "@/lib/api/debug";
import { cn } from "@/lib/utils";

export function PassageCard({ p, tone = "plain", note, clamp = true }: {
  p: PassageRef;
  tone?: "plain" | "kept" | "rejected";
  note?: React.ReactNode;
  clamp?: boolean;     // show the first lines only (the full text is in the title)
}) {
  return (
    <div title={p.text}
      className={cn("rounded border border-line border-l-4 p-2 text-xs",
        tone === "kept" ? "border-l-risk-low" : tone === "rejected" ? "border-l-risk-high opacity-80" : "border-l-brand")}>
      <div className="mb-1 flex flex-wrap gap-x-3 text-ink-muted">
        <span className="font-semibold text-foreground">{p.number != null ? `[${p.number}] ` : ""}#{p.seq}</span>
        <span>{p.section}{p.para ? ` · ${p.para}` : ""}</span>
        <span>{p.kind}</span>
        {p.score != null && <span>score {p.score}</span>}
        {p.via && <span>found by {p.via.replace("+", " and ")}</span>}
        {note}
      </div>
      <p className={cn("whitespace-pre-wrap", clamp && "line-clamp-4")}>{p.text}</p>
    </div>
  );
}
