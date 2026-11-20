// The one number or word that sums up a finished stage, shown on its shape and on the wire leaving it. Taken from the
// stage's summary (backend: each stage module's StageResult.summary); a stage not listed here shows nothing.
import type { DebugStage } from "@/lib/api/debug";

type Summary = Record<string, unknown>;
const n = (v: unknown) => (typeof v === "number" ? v.toLocaleString() : String(v ?? "?"));

const HEADLINES: Record<string, (s: Summary) => string> = {
  source: (s) => `${n(s.pages)} pages`,
  identify: (s) => String(s["classified as"] ?? "").replaceAll("_", " "),
  // the closeness to the World Bank's text when there is one (the full numbers are in the panel)
  extract: (s) => (s["similarity to the World Bank's text"] != null
    ? `${Math.round(Number(s["similarity to the World Bank's text"]) * 100)}% like WB text`
    : `${n(s["characters to chunk"])} chars`),
  tables: (s) => ("skipped" in s ? "skipped" : `${n(s.tables)} tables`),
  figures: (s) => ("skipped" in s ? "skipped" : `${n(s.figures)} figures`),
  chunking: (s) => `${n(s.passages)} passages`,
};

export function headline(stage: DebugStage): string {
  if (!(stage.id in HEADLINES) || !stage.summary) return "";
  return HEADLINES[stage.id](stage.summary);
}
