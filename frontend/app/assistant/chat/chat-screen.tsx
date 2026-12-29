"use client";

import { Download, MessagesSquare, PanelLeftClose, PanelLeftOpen, Search, SquarePen, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import spaces from "@/app/(spaces)/shared/spaces.module.css";
import { usePixieSpeech } from "@/app/workspace/pixie/pixie-voice";
import { SidebarResizer, useSidebar } from "@/components/sidebar";
import { Button } from "@/components/ui/button";
import { ChatGraphs } from "./chat-graphs";
import styles from "./chat.module.css";
import { ChatSidebar } from "./chat-sidebar";
import { ChatThread } from "./chat-thread";
import { SourcesPanel } from "./sources-panel";
import { downloadTranscript } from "./transcript";
import { chatHref, useChat } from "./use-chat";

/** The sources on the right: closed, or those of one answer. Undefined until the person chooses. */
type Shown = { messageId: string; number: number | null } | null | undefined;

const iconButton = "grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground";

// Search and the chats on the left, the conversation or the search results, and the sources of an answer on the right.
// Below 1024px one shows at a time. After Report FE's chat page. `children` is the page itself: the results on
// /assistant/search, and nothing on a chat, which this draws.
export function ChatScreen({ children }: { children: ReactNode }) {
  const searching = usePathname() === "/assistant/search";
  const chat = useChat();
  const { id, service, messages, pending } = chat;
  const [listOpen, setListOpen] = useState(false);
  const [shown, setShown] = useState<Shown>();
  const speech = usePixieSpeech();
  const aside = useRef<HTMLElement>(null);
  const reopen = useRef<HTMLButtonElement>(null);
  const sidebar = useSidebar("assistant");
  const { width, open } = sidebar;

  const cited = (messages ?? []).filter(({ answer }) => answer?.citations.length);
  const chosen = shown ? cited.find((message) => message.id === shown.messageId) : undefined;
  // A wide screen shows the latest sources by itself, until the person closes them.
  const sourced = searching ? undefined : chosen ?? (shown === null ? undefined : cited.at(-1));
  const conversation = chat.conversations.find((item) => item.id === id);
  const error = chat.connectError ?? chat.loadError;

  return (
    <div className="flex min-h-0 flex-1">
      <aside ref={aside} id="chat-sidebar" aria-label="Search and chats" style={width ? ({ "--chat-sidebar-width": `${width}px` } as CSSProperties) : undefined}
        className={`${styles.sidebar} ${listOpen ? "flex w-full" : "hidden"} ${open ? "lg:flex" : "lg:hidden"} relative min-h-0 shrink-0 flex-col border-e border-border bg-card`}>
        <ChatSidebar conversations={chat.conversations} activeId={id} loading={!service && !error} onOpen={() => { speech.stop(); setListOpen(false); setShown(undefined); }} close={<>
          <button type="button" aria-label="Close search and chats" onClick={() => setListOpen(false)} className={`${iconButton} lg:hidden`}><X aria-hidden className="size-5" /></button>
          <button type="button" aria-label="Close the sidebar" title="Close the sidebar" aria-expanded aria-controls="chat-sidebar" className={`${iconButton} max-lg:hidden`}
            onClick={() => { sidebar.setOpen(false); requestAnimationFrame(() => reopen.current?.focus()); }}><PanelLeftClose aria-hidden className="size-5" /></button>
        </>} />
        <div className="hidden lg:contents"><SidebarResizer target={aside} sidebar={sidebar} /></div>
      </aside>

      <main id="main" className={`${listOpen || (chosen && !searching) ? "hidden lg:flex" : "flex"} relative isolate min-h-0 min-w-0 flex-1 flex-col overflow-hidden`}>
        {searching ? null : <ChatGraphs busy={pending !== null && !pending.failed} talking={Boolean(messages?.length || pending)} />}
        <div className={`flex min-h-11 shrink-0 items-center gap-1 px-4 pt-2 ${searching && open ? "lg:hidden" : ""}`}>
          <Button type="button" variant="outline" className="lg:hidden" onClick={() => setListOpen(true)}><MessagesSquare aria-hidden /> Search and chats</Button>
          {open ? null : <div className="flex gap-1 max-lg:hidden">
            <button ref={reopen} type="button" aria-label="Open the sidebar" title="Open the sidebar" aria-expanded={false} aria-controls="chat-sidebar" onClick={() => sidebar.setOpen(true)} className={iconButton}><PanelLeftOpen aria-hidden className="size-5" /></button>
            <Link href="/assistant/search" aria-label="Search" title="Search" className={iconButton}><Search aria-hidden className="size-5" /></Link>
            <Link href={chatHref(null)} aria-label="New chat" title="New chat" className={iconButton}><SquarePen aria-hidden className="size-5" /></Link>
          </div>}
          {!searching && service && conversation && messages?.length ? (
            <button type="button" aria-label="Download this chat" title="Download this chat" onClick={() => downloadTranscript(conversation, messages)}
              className="ms-auto grid size-9 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground pointer-coarse:size-11">
              <Download aria-hidden className="size-4" />
            </button>
          ) : null}
        </div>
        <div className={searching ? `${spaces.shell} min-h-0! flex-1 overflow-y-auto px-4 pt-6 pb-12 sm:px-8` : "contents"}>{children}</div>
        {searching ? null : error ? (
          <div role="alert" className="m-auto flex max-w-md flex-col items-center gap-4 px-4 text-center">
            <p>{error}</p>
            <Button type="button" variant="outline" onClick={chat.connectError ? chat.reconnect : chat.reload}>Try again</Button>
          </div>
        ) : !service || !messages ? (
          <p role="status" className="m-auto text-muted-foreground">Loading…</p>
        ) : (
          <ChatThread chatId={id} service={service} conversation={conversation} speech={speech} messages={messages} pending={pending} working={chat.working}
            draft={chat.draft} setDraft={chat.setDraft} onAsk={(...question) => { speech.stop(); void chat.ask(...question); }} onStop={chat.stop} onDismiss={chat.dismiss}
            onSources={(messageId, number) => setShown({ messageId, number })} onRate={chat.rate} onNotice={chat.setNotice} />
        )}
        {speech.error || chat.saveError ? <p role="alert" className="border-t border-border bg-card px-4 py-3 text-sm text-(--wb-error)">{speech.error || chat.saveError}</p> : null}
        <div role="status" className={chat.notice ? "flex items-center justify-between gap-3 border-t border-border bg-card px-4 text-sm" : "sr-only"}>
          {chat.notice}
          {chat.notice ? <button type="button" aria-label="Dismiss" onClick={() => chat.setNotice("")} className="grid size-11 cursor-pointer place-items-center"><X aria-hidden className="size-4" /></button> : null}
        </div>
      </main>

      {sourced?.answer ? (
        <aside aria-label="Sources" className={`${chosen && !listOpen ? "flex w-full lg:w-80" : "hidden xl:flex xl:w-80"} min-h-0 shrink-0 flex-col border-s border-border bg-card`}>
          <SourcesPanel key={sourced.id} citations={sourced.answer.citations} focus={chosen ? (shown?.number ?? null) : null} onClose={() => setShown(null)} />
        </aside>
      ) : null}
    </div>
  );
}
