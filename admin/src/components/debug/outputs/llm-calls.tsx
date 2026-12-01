"use client";

// Language-model calls exactly as they happened (the backend records them: core.llm.record): the model, the system
// prompt (folded, it is long and the same every time), the user message as sent, and the reply as written, before
// anything was checked or parsed.
import type { LlmCall } from "@/lib/api/debug";

export function LlmCalls({ calls, empty = "No language-model call was made here." }: { calls: LlmCall[]; empty?: string }) {
  if (calls.length === 0) return <p className="text-sm text-ink-muted">{empty}</p>;
  return (
    <ol className="grid gap-3">
      {calls.map((c, i) => (
        <li key={i} className="rounded-lg border border-line">
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-line bg-subtle px-3 py-1.5 text-xs text-ink-muted">
            <span className="font-semibold text-foreground">Call {i + 1}</span>
            <span>{c.model}</span>
            <span>{c.seconds} s</span>
            {c.temperature != null && <span>temperature {c.temperature}</span>}
            {c.max_tokens != null && <span>at most {c.max_tokens} tokens</span>}
          </div>
          <div className="grid gap-2 p-3 text-xs">
            <details>
              <summary className="cursor-pointer font-semibold">System prompt ({c.system.length.toLocaleString()} characters)</summary>
              <pre className="mt-1 max-h-60 overflow-auto rounded bg-subtle p-2 whitespace-pre-wrap">{c.system}</pre>
            </details>
            <div>
              <div className="font-semibold">Sent to the model</div>
              <pre className="mt-1 max-h-72 overflow-auto rounded bg-subtle p-2 whitespace-pre-wrap">{c.user}</pre>
            </div>
            <div>
              <div className="font-semibold">The model&apos;s reply, as written</div>
              <pre className="mt-1 max-h-72 overflow-auto rounded border border-brand-2 bg-brand-soft p-2 whitespace-pre-wrap">{c.reply || "(empty)"}</pre>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
