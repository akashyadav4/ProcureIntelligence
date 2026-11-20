"use client";

// Asking a question of the document, once its stages are done: the question stages (10 to 15) then run on this
// document only. Asking again starts them over with the new question; the document's stages are kept.
import { useState } from "react";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DebugRun } from "@/lib/api/debug";

export function QuestionBox({ run, busy, onAsk }: { run: DebugRun; busy: boolean; onAsk: (question: string) => void }) {
  const [text, setText] = useState(run.question ?? "");
  const ready = run.stages.filter((s) => s.part === "document").every((s) => s.status === "done");
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) onAsk(text.trim()); }}>
      <label className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-line px-3 py-1.5 text-sm">
        <MessageSquare className="size-4 shrink-0 text-ink-muted" aria-hidden />
        <span className="sr-only">Question about this document</span>
        <input value={text} onChange={(e) => setText(e.target.value)} disabled={!ready || busy}
          placeholder={ready ? "Ask a question about this document only…" : "Run the document's stages first (Play), then ask here"}
          className="w-full min-w-0 bg-transparent outline-none disabled:opacity-60" />
      </label>
      <Button type="submit" size="sm" disabled={!ready || busy || !text.trim()}>
        {run.question ? "Ask again" : "Ask"}
      </Button>
    </form>
  );
}
