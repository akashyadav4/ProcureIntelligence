"use client";

import { ArrowUp, BookOpen, CalendarDays, FolderOpen, ListChecks, MessageSquare, Mic, Route, ShieldAlert, Square, Volume2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PrismMark } from "@/components/prism-mark";
import { Button } from "@/components/ui/button";
import { PixieAvatar } from "./prism-companion";
import type { AskSource } from "./ask-stream";
import { usePixieVoiceInput, type PixieSpeech } from "./pixie-voice";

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

const workspacePrompts = [
  { label: "Find lessons", prompt: "Find lessons from similar procurements.", icon: BookOpen },
  { label: "Review risks", prompt: "What risks should I check before issuing a tender?", icon: ShieldAlert },
  { label: "Open projects", prompt: "Show projects", icon: FolderOpen },
];

export function TenderConversation({ inline = false, planning, turns, pending, notice, onSend, visible, speech }: {
  inline?: boolean;
  planning: boolean;
  turns: TenderTurn[];
  pending?: PendingTenderTurn;
  notice: string;
  visible: boolean;
  speech?: PixieSpeech;
  onSend: (question: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const chatBody = useRef<HTMLDivElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const empty = !turns.length && !pending;
  // Dictation on the chat page fills the message box; the person still reviews and sends it.
  const dictation = usePixieVoiceInput((text) => {
    setDraft((current) => current.trim() ? `${current.trimEnd()} ${text}` : text);
    messageInput.current?.focus();
  });
  const listening = dictation.starting || dictation.active || dictation.finishing;
  const suggestions = planning ? starters.map((starter) => ({ ...starter, prompt: starter.label })) : workspacePrompts;
  const answering = !!pending && !pending.error;

  useEffect(() => {
    const body = chatBody.current;
    if (!body || !visible || (!turns.length && !pending)) return;
    const frame = requestAnimationFrame(() => {
      body.scrollTop = body.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [turns.length, pending, visible]);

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
      data-empty={inline ? empty : undefined}
      aria-label={inline ? "Conversation with Pixie" : undefined} aria-labelledby={inline ? undefined : "tender-chat-title"}>
      {!inline && <header className="tender-chat-header">
        <span className="tender-pixie-avatar"><PixieAvatar /></span>
        <div><h2 id="tender-chat-title">Pixie</h2><p>Workspace navigation and report answers</p></div>
      </header>}
      {inline && empty && <div className="chat-introduction">
        <span className="chat-introduction-mark" aria-hidden="true"><PrismMark /></span>
        <h2>What would you like to review?</h2>
        <p>Ask Pixie about a procurement package or find evidence in World Bank reports.</p>
      </div>}
      <div className="tender-chat-body" ref={chatBody} tabIndex={inline && !empty ? 0 : undefined} hidden={inline && empty}>
        {!inline && empty && <div className="tender-welcome">
          <MessageSquare size={22} aria-hidden="true" />
          <h3>What would you like to know?</h3>
          <p>Ask a procurement question or tell Pixie which view to open.</p>
        </div>}
        <div className="tender-transcript" role="log" aria-label="Pixie conversation">
          {turns.map((turn, index) => (
            <div className="tender-turn" key={index}>
              <p className="tender-question"><strong className="sr-only">You: </strong>{turn.question}</p>
              <div className="tender-answer">
                <PixieAvatar />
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
                  {speech && <button type="button" className="tender-read-aloud" onClick={() => {
                    if (speech.text === turn.answer) speech.stop();
                    else speech.play(turn.answer);
                  }}>
                    {speech.text === turn.answer ? <><Square size={15} aria-hidden="true" />Stop reading</>
                      : <><Volume2 size={15} aria-hidden="true" />Read aloud</>}
                  </button>}
                </div>
              </div>
            </div>
          ))}
          {pending && <div className="tender-turn">
            <p className="tender-question"><strong className="sr-only">You: </strong>{pending.question}</p>
            <div className="tender-answer">
              <PixieAvatar />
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
        {planning && (!inline || !empty) && <div className="tender-starters" aria-label="Planning tasks" role="group">
          {starters.map(({ label, icon: Icon }) => (
            <button type="button" key={label} disabled={answering} onClick={() => send(label)}><Icon size={15} aria-hidden="true" />{label}</button>
          ))}
        </div>}
        <form className="tender-composer" onSubmit={submit}>
          <textarea ref={messageInput} aria-label="Message Pixie" placeholder={inline ? "Ask Pixie a question…" : "Ask a question or open a view…"}
            value={draft} onChange={(event) => setDraft(event.target.value)} rows={2} maxLength={1500}
            onKeyDown={inline ? (event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              send(draft);
            } : undefined} />
          {inline ? <div className="chat-composer-bar">
            <button type="button" className="chat-composer-mic" aria-pressed={listening} disabled={dictation.finishing}
              aria-label={listening ? "Stop dictation" : "Dictate a message"} title={listening ? "Stop dictation" : "Dictate a message"}
              onClick={dictation.toggle}><Mic size={18} aria-hidden="true" /></button>
            <span className="chat-composer-hint" aria-live="polite">{dictation.status || "Shift + Enter for a new line"}</span>
            <Button type="submit" aria-label="Send message" disabled={!draft.trim() || answering}><ArrowUp aria-hidden="true" /></Button>
          </div> : <Button type="submit" aria-label="Send message" disabled={!draft.trim() || answering}><ArrowUp aria-hidden="true" /></Button>}
        </form>
        {inline && <p className="chat-disclaimer">Pixie can make mistakes. Check the cited sources before you act.</p>}
        {inline && empty && <div className="chat-suggestions" role="group" aria-label="Suggested prompts">
          {suggestions.map(({ label, prompt, icon: Icon }) => <button type="button" key={label} onClick={() => {
            setDraft(prompt);
            messageInput.current?.focus();
          }}><Icon size={16} aria-hidden="true" />{label}</button>)}
        </div>}
        {notice && <p className="workspace-error" role="status">{notice}</p>}
        {speech?.error && <p className="workspace-error" role="status">{speech.error}</p>}
      </div>
    </section>
  );
}
