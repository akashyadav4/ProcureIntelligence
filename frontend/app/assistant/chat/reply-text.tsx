import { Fragment, type ReactNode } from "react";

const STEP = /^\s*\d+[.)]\s+/;
const BULLET = /^\s*[-*•]\s+/;
const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
/** A line that is all bold is a heading too: "**What stands out**". */
const BOLD_LINE = /^\*\*([^*]+?):?\*\*:?$/;
const ROW = /^\s*\|.*\|\s*$/;
const RULE = /^[\s|:-]+$/;

type Block = { kind: "step" | "bullet" | "text" | "heading" | "table"; lines: string[] };

/** An answer in its parts. Lines of one list, or of one table, stay together. */
export function partsOf(text: string): Block[] {
  const blocks: Block[] = [];
  for (const line of text.split("\n")) {
    const plain = line.trim();
    if (!plain || /^-{3,}$/.test(plain)) continue;
    const heading = HEADING.exec(plain)?.[1] ?? BOLD_LINE.exec(plain)?.[1];
    const kind = heading ? "heading" : ROW.test(line) ? "table" : STEP.test(line) ? "step" : BULLET.test(line) ? "bullet" : "text";
    const last = blocks.at(-1);
    if (kind !== "text" && kind !== "heading" && last?.kind === kind) last.lines.push(line);
    else blocks.push({ kind, lines: [heading?.replaceAll("**", "") ?? plain] });
  }
  return blocks;
}

/** An answer that is still being written: its source numbers are not final, so they wait, and open bold text is closed. */
export function draftOf(text: string) {
  const shown = text.replace(/\s*[[【]\s*\d[^\]】]*(?:[\]】]|$)/g, "").replace(/\s*[[【*#|-]+\s*$/, "");
  const line = shown.slice(shown.lastIndexOf("\n") + 1);
  return (line.match(/\*\*/g)?.length ?? 0) % 2 ? `${shown}**` : shown;
}

/** The answer without its marks, to copy or to read aloud. */
export const plainOf = (text: string) => text.replaceAll("**", "").replace(/^#{1,6}\s+/gm, "").replace(/<br\s*\/?>/gi, "\n");

const cells = (line: string) => line.trim().slice(1, -1).split("|").map((cell) => cell.trim());

// An answer as text: headings, paragraphs, numbered steps, bullets, small tables, **bold**, *italic* and [1] source markers.
// `figures` go under the opening paragraph, before the details.
// Anything else shows as typed; nothing is ever set as HTML. Ported from Report FE, with the source markers added.
export function ReplyText({ text, sources, onSource, figures }: { text: string; sources: readonly number[]; onSource: (number: number) => void; figures?: ReactNode }) {
  const inline = (line: string): ReactNode[] =>
    line.split(/(\*\*.+?\*\*|\*[^*\s](?:[^*]*[^*\s])?\*|<br\s*\/?>|\[\d+\])/gi).map((part, index) => {
      if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return <strong key={index} className="font-semibold">{part.slice(2, -2)}</strong>;
      if (part.length > 2 && /^\*[^*]+\*$/.test(part)) return <em key={index}>{part.slice(1, -1)}</em>;
      if (/^<br/i.test(part)) return <br key={index} />;
      const number = Number(/^\[(\d+)\]$/.exec(part)?.[1]);
      if (number && sources.includes(number)) {
        return (
          <button key={index} type="button" aria-label={`Source ${number}`} onClick={() => onSource(number)}
            className="ms-0.5 inline-grid min-h-5 min-w-5 cursor-pointer place-items-center rounded-full bg-accent px-1 align-text-top text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground pointer-coarse:min-h-7 pointer-coarse:min-w-7">
            {number}
          </button>
        );
      }
      return <Fragment key={index}>{part}</Fragment>;
    });

  const parts = partsOf(text);
  // The figures follow the opening text, or lead when the answer opens with a heading or a list.
  const opening = parts.findIndex(({ kind }) => kind !== "text");
  const lead = opening < 0 ? Math.min(1, parts.length) : opening;
  const show = ({ kind, lines }: Block, index: number) => {
    if (kind === "text") return <p key={index}>{inline(lines[0])}</p>;
    if (kind === "heading") return <h3 key={index} className="mt-3 text-lg leading-snug font-semibold first:mt-0">{inline(lines[0])}</h3>;
    if (kind === "table") {
      const [head, ...rows] = lines.filter((line) => !RULE.test(line)).map(cells);
      return (
        <div key={index} className="overflow-x-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label="Table in the answer">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-muted"><tr>{head?.map((cell, n) => <th key={n} scope="col" className="px-3 py-2 text-start font-semibold">{inline(cell)}</th>)}</tr></thead>
            <tbody>{rows.map((row, n) => <tr key={n} className="border-t border-border">{row.map((cell, m) => <td key={m} className="px-3 py-2 align-top">{inline(cell)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    }
    const List = kind === "step" ? "ol" : "ul";
    return (
      <List key={index} className={`flex flex-col gap-2.5 ps-5 marker:text-primary ${kind === "step" ? "list-decimal marker:font-semibold" : "list-disc"}`}>
        {lines.map((line, n) => <li key={n} className="ps-1">{inline(line.replace(kind === "step" ? STEP : BULLET, "").trim())}</li>)}
      </List>
    );
  };
  return (
    <div className="flex flex-col gap-3 leading-7 break-words">
      {parts.slice(0, lead).map(show)}
      {figures ? <div className="my-1">{figures}</div> : null}
      {parts.slice(lead).map((part, index) => show(part, lead + index))}
    </div>
  );
}
