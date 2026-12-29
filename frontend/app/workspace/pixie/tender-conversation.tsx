"use client";

import { ArrowUp, Check, ChevronDown, FileText, MessageSquare, Mic, Paperclip, Sparkles, Square, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { PrismMark } from "@/components/prism-mark";
import { Button } from "@/components/ui/button";
import { PixieAvatar } from "./prism-companion";
import type { AskSource } from "./ask-stream";
import { answerModel, documentTypes, fileSize, maxMessageLength, starters, useChatDocuments, workspacePrompts } from "./chat-options";
import { usePixieVoiceInput, type PixieSpeech } from "./pixie-voice";

/** `at` is when it was answered. Only the chat page saves it. */
export type TenderTurn = { question: string; answer: string; sources?: AskSource[]; at?: string };
export type PendingTenderTurn = TenderTurn & { status: string; error?: string };

export type TenderContext = {
  category: string;
  method: string;
  tenderDate: string;
};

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
  const fileInput = useRef<HTMLInputElement>(null);
  const { documents, notice: documentNotice, attach, remove } = useChatDocuments();
  const [dragging, setDragging] = useState(false);
  const [modelMenu, setModelMenu] = useState(false);
  const used = Math.round(draft.length / maxMessageLength * 100);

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
        <h2>What would you like to do?</h2>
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
        <form className="tender-composer" onSubmit={submit} data-dragging={inline && dragging}
          onDragOver={inline ? (event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            setDragging(true);
          } : undefined}
          onDragLeave={inline ? (event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
          } : undefined}
          onDrop={inline ? (event) => {
            if (!event.dataTransfer.files.length) return;
            event.preventDefault();
            setDragging(false);
            attach(event.dataTransfer.files);
          } : undefined}>
          {inline && documents.length > 0 && <ul className="chat-documents" aria-label="Attached documents">
            {documents.map((file, index) => <li key={file.name + file.size}>
              <FileText size={16} aria-hidden="true" />
              <span className="chat-document-name" title={file.name}>{file.name}</span>
              <span className="chat-document-size">{fileSize(file.size)}</span>
              <button type="button" aria-label={`Remove ${file.name}`} title="Remove" onClick={() => {
                remove(index);
                messageInput.current?.focus();
              }}><X size={14} aria-hidden="true" /></button>
            </li>)}
          </ul>}
          <textarea ref={messageInput} aria-label="Message Pixie" placeholder={inline ? "Ask Pixie a question…" : "Ask a question or open a view…"}
            value={draft} onChange={(event) => setDraft(event.target.value)} rows={2} maxLength={maxMessageLength}
            onKeyDown={inline ? (event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              send(draft);
            } : undefined} />
          {inline ? <div className="chat-composer-bar">
            <input ref={fileInput} type="file" multiple accept={documentTypes} hidden onChange={(event) => {
              if (event.target.files) attach(event.target.files);
              event.target.value = "";
            }} />
            <button type="button" className="chat-composer-attach" aria-label="Attach documents" title="Attach documents"
              onClick={() => fileInput.current?.click()}><Paperclip size={18} aria-hidden="true" /></button>
            <button type="button" className="chat-composer-mic" aria-pressed={listening} disabled={dictation.finishing}
              aria-label={listening ? "Stop dictation" : "Dictate a message"} title={listening ? "Stop dictation" : "Dictate a message"}
              onClick={dictation.toggle}><Mic size={18} aria-hidden="true" /></button>
            <span className="chat-composer-hint" aria-live="polite">{dictation.status
              || (documents.length ? "Pixie does not read attached documents yet" : "Shift + Enter for a new line")}</span>
            <span className="chat-composer-usage" title={`${draft.length} of ${maxMessageLength} characters`}
              style={{ "--used": `${used}%` } as CSSProperties} data-near={used >= 90}>
              <span className="sr-only">Message length: </span>{used}%<span className="chat-usage-ring" aria-hidden="true" />
            </span>
            <div className="chat-model" onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setModelMenu(false);
            }} onKeyDown={(event) => {
              if (event.key === "Escape" && modelMenu) { event.stopPropagation(); setModelMenu(false); }
            }}>
              <button type="button" className="chat-model-button" aria-expanded={modelMenu} aria-controls="chat-model-menu"
                aria-label={`Answer model: ${answerModel}`} onClick={() => setModelMenu((open) => !open)}>
                <Sparkles size={15} aria-hidden="true" />{answerModel}<ChevronDown size={15} aria-hidden="true" />
              </button>
              {modelMenu && <div id="chat-model-menu" className="chat-model-menu">
                <p className="chat-model-option"><Check size={15} aria-hidden="true" />{answerModel}</p>
                <p className="chat-model-note">The model is set on the PRISM server.</p>
              </div>}
            </div>
            <Button type="submit" aria-label="Send message" disabled={!draft.trim() || answering}><ArrowUp aria-hidden="true" /></Button>
          </div> : <Button type="submit" aria-label="Send message" disabled={!draft.trim() || answering}><ArrowUp aria-hidden="true" /></Button>}
        </form>
        {inline && documentNotice && <p className="workspace-error" role="status">{documentNotice}</p>}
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
