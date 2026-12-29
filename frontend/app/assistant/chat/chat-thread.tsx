"use client";

import { ArrowRight, BookmarkPlus, BookOpen, Copy, RotateCcw, Square, ThumbsDown, ThumbsUp, Volume2, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SaveAnswer } from "@/app/(spaces)/shared/save-answer";
import { starters as planningTasks, promptsFor, useChatDocuments } from "@/app/workspace/pixie/chat-options";
import type { PixieSpeech } from "@/app/workspace/pixie/pixie-voice";
import { GuidedApproach } from "../search/guided-approach";
import { AnswerBlocks, Figures } from "./answer-blocks";
import { AssistantLine } from "./assistant-line";
import styles from "./chat.module.css";
import { ChatComposer } from "./chat-composer";
import type { ChatService, Conversation, Feedback, Message } from "./chat-types";
import { draftOf, plainOf, ReplyText } from "./reply-text";
import type { Pending } from "./use-chat";
import { WhyDialog } from "./why-dialog";

const time = new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" });

function IconAction({ icon: Icon, label, pressed, onClick }: { icon: LucideIcon; label: string; pressed?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}
      className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground aria-pressed:bg-accent aria-pressed:text-primary pointer-coarse:size-11">
      <Icon aria-hidden className="size-4" />
    </button>
  );
}

type Suggestion = { label: string; icon?: LucideIcon };

function Suggestions({ items, label: name = "Suggested questions", disabled, onAsk }: { items: readonly (string | Suggestion)[]; label?: string; disabled: boolean; onAsk: (text: string) => void }) {
  return (
    <ul aria-label={name} className="flex flex-wrap gap-2">
      {items.map((item): Suggestion => (typeof item === "string" ? { label: item } : item)).map(({ label, icon: Icon }) => (
        <li key={label}>
          <button type="button" disabled={disabled} onClick={() => onAsk(label)}
            className="flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-4 text-start text-sm hover:border-primary hover:text-primary disabled:cursor-default disabled:opacity-60 pointer-coarse:min-h-11">
            {Icon ? <Icon aria-hidden className="size-4 shrink-0" /> : null}{label}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** What to ask next, under the last answer: a card each, after Report FE's reply footer. */
function NextQuestions({ items, disabled, onAsk }: { items: readonly string[]; disabled: boolean; onAsk: (text: string) => void }) {
  return (
    <section aria-label="Next questions" className="@container">
      <h3 className="mb-2 text-sm font-semibold text-muted-foreground">You could ask next</h3>
      <ul className="grid gap-2 @xl:grid-cols-3">
        {items.map((item) => (
          <li key={item}>
            <button type="button" disabled={disabled} onClick={() => onAsk(item)}
              className="flex h-full min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-start text-sm hover:border-primary hover:text-primary disabled:cursor-default disabled:opacity-60">
              {item}<ArrowRight aria-hidden className="size-4 shrink-0 text-primary" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Question({ text, at }: { text: string; at?: string }) {
  return (
    <div className="flex flex-col items-end gap-1">
      <span className="sr-only">You said</span>
      <p className="max-w-[85%] rounded-2xl rounded-ee-md border border-border bg-card px-4 py-2.5 break-words whitespace-pre-wrap">{text}</p>
      {at ? <span className="text-xs text-muted-foreground">{time.format(new Date(at))}</span> : null}
    </div>
  );
}

function Reply({ message, question, service, speech, rateable, onSources, onRate, onNotice }: {
  message: Message; question: string; service: ChatService; speech: PixieSpeech; rateable: boolean; onSources: (messageId: string, number: number | null) => void; onRate: (value: Feedback) => void; onNotice: (text: string) => void;
}) {
  const { answer } = message;
  const citations = answer?.citations ?? [];
  const text = plainOf(answer?.text ?? message.text);
  const figures = answer?.blocks.filter(({ type }) => type === "metric") ?? [];
  const reading = speech.text === text;
  const copy = () => navigator.clipboard.writeText(text).then(
    () => onNotice("Answer copied."),
    () => onNotice("The answer could not be copied. Select the text and copy it."),
  );
  return (
    <article aria-label="Answer from PRISM" data-reply className="flex flex-col gap-3">
      <AssistantLine time={message.created_at ? time.format(new Date(message.created_at)) : undefined} sample={message.sample} />
      <ReplyText text={answer?.text ?? message.text} sources={citations.map(({ number }) => number)} onSource={(number) => onSources(message.id, number)}
        figures={figures.length ? <Figures blocks={figures} /> : undefined} />
      {answer ? <AnswerBlocks blocks={answer.blocks.filter(({ type }) => type !== "metric")} citations={citations} /> : null}
      {answer?.output_note ? <p className="text-sm text-muted-foreground">{answer.output_note}</p> : null}
      {answer?.conflicts?.map(({ summary, used }) => (
        <div key={summary} className="rounded-lg bg-(--wb-warning-bg) px-4 py-3 text-sm text-(--wb-warning)">
          <p className="font-semibold">Sources disagree</p>
          <p>{summary} {used}</p>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-1">
        <IconAction icon={Copy} label="Copy answer" onClick={copy} />
        <IconAction icon={reading ? Square : Volume2} label={reading ? "Stop reading" : "Read aloud"} onClick={() => (reading ? speech.stop() : speech.play(text))} />
        {rateable && answer?.status === "answered" ? (
          <>
            <IconAction icon={ThumbsUp} label="Helpful" pressed={message.feedback === "helpful"} onClick={() => onRate("helpful")} />
            <IconAction icon={ThumbsDown} label="Not helpful" pressed={message.feedback === "not_helpful"} onClick={() => onRate("not_helpful")} />
          </>
        ) : null}
        {citations.length ? <IconAction icon={BookOpen} label="Show sources" onClick={() => onSources(message.id, null)} /> : null}
        <SaveAnswer answer={{ id: rateable && !message.sample ? answer?.id : undefined, question, text: answer?.text ?? message.text, citations, blocks: answer?.blocks ?? [] }}
          trigger={<button type="button" className="flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-accent pointer-coarse:min-h-11"><BookmarkPlus aria-hidden className="size-4" />Save</button>} />
        {answer?.claim_id ? <WhyDialog service={service} claimId={answer.claim_id} /> : null}
      </div>
    </article>
  );
}

type Props = {
  chatId: string | null;
  service: ChatService;
  /** The open chat, unless it is new. */
  conversation: Conversation | undefined;
  speech: PixieSpeech;
  messages: Message[];
  /** The question on its way in this chat, or the one that failed. */
  pending: Pending | null;
  /** Any chat has a question on its way: one at a time. */
  working: boolean;
  draft: string;
  setDraft: (text: string | ((current: string) => string)) => void;
  onAsk: (text: string) => void;
  onStop: () => void;
  onDismiss: () => void;
  onSources: (messageId: string, number: number | null) => void;
  onRate: (message: Message, value: Feedback) => void;
  onNotice: (text: string) => void;
};

// The conversation and the message box, after Report FE's chat: a new chat has the box in the middle of the screen,
// under the headline; it moves to the bottom with the first question.
export function ChatThread({ chatId, service, conversation, speech, messages, pending, working, draft, setDraft, onAsk, onStop, onDismiss, onSources, onRate, onNotice }: Props) {
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const last = messages.at(-1);
  const empty = messages.length === 0 && !pending;
  const answering = pending !== null && !pending.failed;
  const { reports } = service;
  const prompts = promptsFor(reports);
  const documents = useChatDocuments();
  const [documentsOf, setDocumentsOf] = useState(chatId);
  if (documentsOf !== chatId) {
    // Documents stay when a new chat gets its address, not when another chat opens.
    setDocumentsOf(chatId);
    if (documentsOf !== null || !pending) documents.clear();
  }

  // Only the list scrolls. It follows an answer as it is written until the answer's start is at the top, so that it is read
  // from there. Someone who scrolls meanwhile stays where they are, until the next question or chat.
  const asking = pending?.text;
  const at = useRef<{ chat: string | null; asking?: string; top: number }>({ chat: null, top: -1 });
  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const before = at.current;
    const fresh = before.top < 0 || before.chat !== chatId || (asking !== undefined && asking !== before.asking);
    const moved = Math.abs(box.scrollTop - before.top) > 4;
    at.current = { chat: chatId, asking, top: before.top };
    if (moved && !fresh) return;
    const reply = asking !== undefined && !pending?.answer ? null : [...box.querySelectorAll("[data-reply]")].at(-1);
    box.scrollTop = reply ? box.scrollTop + reply.getBoundingClientRect().top - box.getBoundingClientRect().top - 16 : box.scrollHeight;
    at.current.top = box.scrollTop;
  }, [chatId, messages.length, asking, pending?.answer, pending?.failed]);

  function send(text: string, { clear = false } = {}) {
    if (!text.trim() || working) return;
    onAsk(text);
    if (clear) setDraft("");
    documents.dismiss();
    input.current?.focus();
  }

  return (
    <div className={`flex min-h-0 flex-1 flex-col ${empty ? "justify-center-safe overflow-y-auto pb-[6vh]" : ""}`}>
      {empty ? (
        <div className="px-4 pt-6 pb-8 text-center">
          <h1 className="mx-auto max-w-[13em] text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.05] font-normal! tracking-[-0.04em] text-balance">
            What do you want to <span className="text-primary">find</span>?
          </h1>
          <p className="mx-auto mt-4 max-w-[38rem] text-pretty text-muted-foreground">{reports ? "Find evidence in World Bank reports, or ask PRISM to open a project or package." : "Ask about projects, packages, contracts, suppliers or risks. Every answer lists its sources."}</p>
        </div>
      ) : (
        <div ref={list} className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-6">
          <h1 className="sr-only">Chat</h1>
          <div className="mx-auto flex max-w-[52rem] flex-col gap-6">
            {messages.map((message, index) => message.role === "user"
              ? <Question key={message.id} text={message.text} at={message.created_at} />
              : <Reply key={message.id} message={message} question={messages[index - 1]?.text ?? ""} service={service} speech={speech} rateable={!reports} onSources={onSources} onRate={(value) => onRate(message, value)} onNotice={onNotice} />)}
            {!pending && last?.answer?.follow_ups?.length ? <NextQuestions items={last.answer.follow_ups} disabled={working} onAsk={(text) => send(text)} /> : null}
            {pending ? <Question text={pending.text} /> : null}
            {answering ? (
              <div data-reply className="flex flex-col gap-3">
                <AssistantLine stage={pending.stage} />
                {pending.answer ? <div className={styles.writing}><ReplyText text={draftOf(pending.answer)} sources={[]} onSource={() => {}} /></div> : null}
              </div>
            ) : null}
            {pending?.failed ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
                <p>{pending.failed}</p>
                <button type="button" onClick={() => onAsk(pending.text)} className="ui-button" data-variant="outline"><RotateCcw aria-hidden /> Try again</button>
                <button type="button" onClick={() => { if (!draft) setDraft(pending.text); onDismiss(); input.current?.focus(); }} className="min-h-11 cursor-pointer px-2 font-semibold text-primary hover:underline">Edit question</button>
              </div>
            ) : null}
          </div>
        </div>
      )}

      <p role="status" className="sr-only">{answering ? "PRISM is working on an answer." : last?.role === "assistant" ? "The answer is ready." : ""}</p>

      <form className={`mx-auto w-full shrink-0 px-4 ${empty ? "max-w-[47rem]" : "max-w-[54rem] pb-3"}`} onSubmit={(event) => { event.preventDefault(); send(draft, { clear: true }); }}>
        {conversation?.planning && !empty ? <div className="pb-3"><Suggestions label="Planning tasks" items={planningTasks} disabled={working} onAsk={(text) => send(text)} /></div> : null}
        <ChatComposer input={input} empty={empty} reports={reports} maxLength={service.maxLength} draft={draft} setDraft={setDraft}
          documents={documents} answering={answering} working={working} onSend={() => send(draft, { clear: true })} onStop={onStop} />
        <p id="chat-hint" className="mt-2 text-center text-xs text-muted-foreground">
          <span className="sr-only">Press Enter to send, or Shift and Enter for a new line. </span>
          PRISM can make mistakes. Check the cited sources before you act.
        </p>
      </form>

      {empty ? (
        <div className="mx-auto max-w-[47rem] px-4 pt-5 [&_ul]:justify-center">
          <Suggestions label="Suggested prompts" items={prompts} disabled={working} onAsk={(label) => {
            setDraft(prompts.find((item) => item.label === label)?.prompt ?? label);
            input.current?.focus();
          }} />
        </div>
      ) : null}
      {empty ? <div className="mx-auto px-4 pt-4 text-center"><GuidedApproach /></div> : null}
    </div>
  );
}
