"use client";

import { ArrowUp, CalendarDays, ListChecks, MessageSquare, Route } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PrismMark } from "@/components/prism-mark";
import { Button } from "@/components/ui/button";
import { PixieAvatar } from "./prism-companion";
import type { AskSource } from "./ask-stream";

export type TenderTurn = { question: string; answer: string; sources?: AskSource[] };
export type PendingTenderTurn = TenderTurn & { status: string; error?: string };

export type TenderContext = {
  category: string;
  method: string;
  tenderDate: string;
};

const starters = [
  { label: "Build a tender timeline", icon: CalendarDays },
  { label: "Check what’s missing", icon: ListChecks },
  { label: "Draft the next steps", icon: Route },
];

export function TenderConversation({ inline = false, planning, turns, pending, notice, selectedTurn, onSend, visible }: {
  inline?: boolean;
  planning: boolean;
  turns: TenderTurn[];
  pending?: PendingTenderTurn;
  notice: string;
  selectedTurn?: number;
  visible: boolean;
  onSend: (question: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const chatBody = useRef<HTMLDivElement>(null);
  const answering = !!pending && !pending.error;

  useEffect(() => {
    const body = chatBody.current;
    if (!body || !visible || (!turns.length && !pending)) return;
    const frame = requestAnimationFrame(() => {
      const target = selectedTurn === undefined ? null : body.querySelector(`[data-turn-index="${selectedTurn}"]`);
      body.scrollTop = target ? body.scrollTop + target.getBoundingClientRect().top - body.getBoundingClientRect().top : body.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [turns.length, pending, selectedTurn, visible]);

  function send(question: string) {
    const text = question.trim();
    if (!text || answering) return;
    onSend(text);
    setDraft("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send(draft);
  }

  return (
    <section className={inline ? "tender-chat workspace-chat-thread" : "tender-chat"}
      aria-label={inline ? "Conversation with Pixie" : undefined} aria-labelledby={inline ? undefined : "tender-chat-title"}>
      {!inline && <header className="tender-chat-header">
        <span className="tender-pixie-avatar"><PixieAvatar /></span>
        <div><h2 id="tender-chat-title">Pixie</h2><p>Answers from World Bank reports</p></div>
      </header>}
      <div className="tender-chat-body" ref={chatBody} tabIndex={inline ? 0 : undefined}>
        {!turns.length && !pending && <div className="tender-welcome">
          <MessageSquare size={22} aria-hidden="true" />
          {inline ? <h2>What would you like to know?</h2> : <h3>What would you like to know?</h3>}
          <p>Ask a procurement question.</p>
        </div>}
        <div className="tender-transcript" role="log" aria-label="Pixie conversation">
          {turns.map((turn, index) => (
            <div className="tender-turn" key={index} data-turn-index={index}>
              <p className="tender-question"><strong className="sr-only">You: </strong>{turn.question}</p>
              <div className="tender-answer">
                <span className="tender-avatar"><PrismMark /></span>
                <div className="tender-answer-body">
                  {turn.sources === undefined && <small>Sample response</small>}
                  <p>{turn.answer}</p>
                  {!!turn.sources?.length && <details className="tender-sources">
                    <summary>Sources ({turn.sources.length})</summary>
                    <ol>{turn.sources.map((source, index) => <li key={index}>
                      {source.url && /^https?:\/\//i.test(source.url)
                        ? <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
                        : source.title}
                    </li>)}</ol>
                  </details>}
                </div>
              </div>
            </div>
          ))}
          {pending && <div className="tender-turn">
            <p className="tender-question"><strong className="sr-only">You: </strong>{pending.question}</p>
            <div className="tender-answer">
              <span className="tender-avatar"><PrismMark /></span>
              <div className="tender-answer-body">
                {pending.answer && <p>{pending.answer}</p>}
                {pending.error ? <>
                  <p className="workspace-error" role="alert">{pending.error}</p>
                  <Button type="button" variant="outline" onClick={() => onSend(pending.question)}>Try again</Button>
                </> : <p role="status">{pending.status}</p>}
              </div>
            </div>
          </div>}
        </div>
      </div>
      <div className="tender-chat-footer">
        {planning && <div className="tender-starters" aria-label="Planning tasks" role="group">
          {starters.map(({ label, icon: Icon }) => (
            <button type="button" key={label} disabled={answering} onClick={() => send(label)}><Icon size={15} aria-hidden="true" />{label}</button>
          ))}
        </div>}
        <form className="tender-composer" onSubmit={submit}>
          <textarea aria-label="Message Pixie" placeholder="Ask a procurement question…" value={draft}
            onChange={(event) => setDraft(event.target.value)} rows={2} maxLength={1500} />
          <Button type="submit" aria-label="Send message" disabled={!draft.trim() || answering}><ArrowUp aria-hidden="true" /></Button>
        </form>
        {notice && <p className="workspace-error" role="status">{notice}</p>}
      </div>
    </section>
  );
}
