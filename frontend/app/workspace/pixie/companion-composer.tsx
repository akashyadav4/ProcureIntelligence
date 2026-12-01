"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function CompanionComposer({ draft, answering, onDraft, onSend, onClose }: {
  draft: string;
  answering: boolean;
  onDraft: (draft: string) => void;
  onSend: (question: string) => void;
  onClose: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

  useEffect(() => { input.current?.focus(); }, []);

  return <section id="prism-quick-chat" aria-label="Quick message" className="prism-quick-chat" data-mode="message" onKeyDown={(event) => {
    if (event.key === "Escape") { event.stopPropagation(); onClose(); }
  }}>
    <form className="prism-quick-form" onSubmit={(event) => {
      event.preventDefault();
      if (!draft.trim() || answering) return;
      try { onSend(draft.trim()); setError(""); } catch { setError("Could not save the message. Try again."); }
    }}>
      <input ref={input} aria-label="Quick message" placeholder="Ask about this package…" value={draft} maxLength={1500} onChange={(event) => onDraft(event.target.value)} />
      <button type="submit" className="prism-quick-send" aria-label="Send quick message" disabled={!draft.trim() || answering}><ArrowUp size={18} aria-hidden="true" /></button>
    </form>
    {error && <p className="workspace-error" role="alert">{error}</p>}
  </section>;
}
