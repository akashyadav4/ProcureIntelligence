import { Fragment, type ReactNode } from "react";

const STEP = /^\d+\.\s+/;
const BULLET = /^[-*]\s+/;

// An answer as text: paragraphs, numbered steps, bullets, **bold** and [1] source markers. Anything else shows as
// typed; nothing is ever set as HTML. Ported from Report FE, with the source markers added.
export function ReplyText({ text, sources, onSource }: { text: string; sources: readonly number[]; onSource: (number: number) => void }) {
  const inline = (line: string): ReactNode[] =>
    line.split(/(\*\*.+?\*\*|\[\d+\])/g).map((part, index) => {
      if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return <strong key={index} className="font-bold">{part.slice(2, -2)}</strong>;
      const number = Number(/^\[(\d+)\]$/.exec(part)?.[1]);
      if (number && sources.includes(number)) {
        return (
          <button key={index} type="button" aria-label={`Source ${number}`} onClick={() => onSource(number)}
            className="cursor-pointer rounded-sm px-0.5 font-semibold text-primary underline-offset-2 hover:underline pointer-coarse:px-1.5 pointer-coarse:py-1">
            {part}
          </button>
        );
      }
      return <Fragment key={index}>{part}</Fragment>;
    });

  const blocks: { kind: "step" | "bullet" | "text"; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const kind = STEP.test(line) ? "step" : BULLET.test(line) ? "bullet" : "text";
    const last = blocks.at(-1);
    if (kind !== "text" && last?.kind === kind) last.lines.push(line);
    else blocks.push({ kind, lines: [line] });
  }
  return (
    <div className="flex flex-col gap-3 leading-relaxed break-words">
      {blocks.map(({ kind, lines }, index) => {
        if (kind === "text") return <p key={index}>{inline(lines[0])}</p>;
        const List = kind === "step" ? "ol" : "ul";
        return (
          <List key={index} className={`flex flex-col gap-2 ps-6 marker:text-muted-foreground ${kind === "step" ? "list-decimal marker:font-semibold" : "list-disc"}`}>
            {lines.map((line, n) => <li key={n} className="ps-1">{inline(line.replace(kind === "step" ? STEP : BULLET, ""))}</li>)}
          </List>
        );
      })}
    </div>
  );
}
