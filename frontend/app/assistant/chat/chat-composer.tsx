"use client";

import { ArrowUp, FileText, Mic, Paperclip, Square, X } from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import { answerModel, documentTypes, fileSize, type useChatDocuments } from "@/app/workspace/pixie/chat-options";
import { usePixieVoiceInput } from "@/app/workspace/pixie/pixie-voice";
import type { Output } from "./chat-types";

const outputs: { value: Output; label: string }[] = [
  { value: "auto", label: "Automatic" }, { value: "text", label: "Text" }, { value: "table", label: "Table" }, { value: "chart", label: "Chart" },
];
const tool = "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground disabled:cursor-default disabled:opacity-60 aria-pressed:bg-primary aria-pressed:text-primary-foreground pointer-coarse:size-11";
const count = new Intl.NumberFormat("en");

type Props = {
  input: RefObject<HTMLTextAreaElement | null>;
  empty: boolean;
  /** Answers come from Ask PRISM: documents can be attached, and there is no output choice. */
  reports: boolean;
  maxLength: number;
  draft: string;
  setDraft: (text: string | ((current: string) => string)) => void;
  output: Output;
  setOutput: (output: Output) => void;
  documents: ReturnType<typeof useChatDocuments>;
  /** `answering` is this chat; `working` is any chat. */
  answering: boolean;
  working: boolean;
  onSend: () => void;
  onStop: () => void;
};

/** The message box, with the tools of Ask PRISM: documents, dictation, the message length and the answer model. */
export function ChatComposer({ input, empty, reports, maxLength, draft, setDraft, output, setOutput, documents, answering, working, onSend, onStop }: Props) {
  const files = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  // Dictation fills the box. The person still reads and sends the message.
  const dictation = usePixieVoiceInput((text) => {
    setDraft((current) => (current.trim() ? `${current.trimEnd()} ${text}` : text).slice(0, maxLength));
    input.current?.focus();
  });
  const listening = dictation.starting || dictation.active || dictation.finishing;
  const attached = reports ? documents.documents : [];
  const status = dictation.status || (attached.length ? "PRISM does not read attached documents yet." : "");

  return (
    <div data-dragging={dragging || undefined}
      className="rounded-2xl border border-border bg-card p-2 shadow-(--wb-shadow-float) focus-within:border-primary data-dragging:border-dashed data-dragging:border-primary"
      onDragOver={reports ? (event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      } : undefined}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={reports ? (event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragging(false);
        documents.attach(event.dataTransfer.files);
      } : undefined}>
      {attached.length ? (
        <ul aria-label="Attached documents" className="flex flex-wrap gap-2 px-1 pt-1 pb-2">
          {attached.map((file, index) => (
            <li key={file.name + file.size} className="flex max-w-full items-center gap-2 rounded-lg border border-border bg-muted ps-2.5 text-sm">
              <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="max-w-56 truncate" title={file.name}>{file.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{fileSize(file.size)}</span>
              <button type="button" aria-label={`Remove ${file.name}`} title="Remove" onClick={() => { documents.remove(index); input.current?.focus(); }}
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground pointer-coarse:size-11">
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <textarea ref={input} rows={empty ? 2 : 1} maxLength={maxLength} aria-label="Message" aria-describedby="chat-hint" value={draft}
        placeholder={empty ? "Ask a question" : "Ask a follow-up"}
        className="field-sizing-content block max-h-48 min-h-11 w-full resize-none bg-transparent px-2.5 py-2 outline-none placeholder:text-muted-foreground"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onSend();
        }} />
      <p role="status" className={status ? "px-2.5 pb-1 text-sm text-muted-foreground" : "sr-only"}>{status}</p>
      {reports && documents.notice ? <p role="alert" className="px-2.5 pb-1 text-sm text-(--wb-error)">{documents.notice}</p> : null}
      <div className="flex items-center gap-1">
        {reports ? (
          <>
            <input ref={files} type="file" multiple accept={documentTypes} hidden onChange={(event) => {
              if (event.target.files) documents.attach(event.target.files);
              event.target.value = "";
            }} />
            <button type="button" aria-label="Attach documents" title="Attach documents" onClick={() => files.current?.click()} className={tool}><Paperclip aria-hidden className="size-4.5" /></button>
          </>
        ) : null}
        <button type="button" aria-pressed={listening} disabled={dictation.finishing} aria-label="Dictate a message" title={listening ? "Stop dictation" : "Dictate a message"}
          onClick={dictation.toggle} className={tool}><Mic aria-hidden className="size-4.5" /></button>
        {reports ? null : (
          <label className="ms-1 flex items-center gap-2 text-sm text-muted-foreground">
            <span className="max-sm:sr-only">Show as</span>
            <select value={output} onChange={(event) => setOutput(event.target.value as Output)} className="min-h-9 cursor-pointer rounded-md border border-border bg-card px-2 text-foreground pointer-coarse:min-h-11">
              {outputs.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        )}
        <div className="ms-auto flex items-center gap-3 ps-2">
          {draft ? <span className={`text-xs tabular-nums ${draft.length >= maxLength * 0.9 ? "font-semibold text-(--wb-warning)" : "text-muted-foreground"}`}>
            <span className="sr-only">Message length: </span>{count.format(draft.length)}<span aria-hidden> / </span><span className="sr-only"> of </span>{count.format(maxLength)}
          </span> : null}
          {reports ? <span title="The model is set on the PRISM server." className="text-xs text-muted-foreground max-sm:hidden"><span className="sr-only">Answer model: </span>{answerModel}</span> : null}
          {answering ? (
            <button key="stop" type="button" aria-label="Stop" title="Stop" onClick={onStop} className="grid size-11 cursor-pointer place-items-center rounded-full border border-border hover:bg-accent"><Square aria-hidden className="size-4" /></button>
          ) : (
            <button key="send" type="submit" aria-label="Send" title="Send" disabled={!draft.trim() || working}
              className="grid size-11 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground hover:bg-(--wb-primary-hover) disabled:cursor-default disabled:bg-muted disabled:text-muted-foreground">
              <ArrowUp aria-hidden className="size-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
