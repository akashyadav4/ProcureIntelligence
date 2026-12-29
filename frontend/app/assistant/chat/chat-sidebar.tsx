"use client";

import { ArrowRight, Search, SquarePen, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { searchUrl } from "../search/filters";
import type { Conversation } from "./chat-types";
import { chatHref } from "./use-chat";

/** Newest first, under Today, Yesterday, Last 7 days and Earlier. */
export function groupByAge(conversations: Conversation[], now = new Date()) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).getTime();
  const groups: { name: string; from: number; items: Conversation[] }[] = [
    { name: "Today", from: midnight.getTime(), items: [] },
    { name: "Yesterday", from: daysAgo(1), items: [] },
    { name: "Last 7 days", from: daysAgo(7), items: [] },
    { name: "Earlier", from: -Infinity, items: [] },
  ];
  // A chat saved by Ask PRISM may have no time: it is among the earlier ones.
  const time = ({ updated_at }: Conversation) => Date.parse(updated_at) || 0;
  for (const item of [...conversations].sort((a, b) => time(b) - time(a))) {
    const at = time(item);
    groups.find(({ from }) => at >= from)!.items.push(item);
  }
  return groups.filter(({ items }) => items.length);
}

/** Search and the chats: one field finds a chat as you type, and Enter looks through all of PRISM.
    Soft pills with no lines round them, after Report FE's chat sidebar. `close` is the button that closes it. */
export function ChatSidebar({ conversations, activeId, loading, close, onOpen }: { conversations: Conversation[]; activeId: string | null; loading: boolean; close: ReactNode; onOpen: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const words = query.trim();
  const needle = words.toLowerCase();
  const found = conversations.filter(({ title }) => title.toLowerCase().includes(needle));
  const packageChats = found.filter(({ packageChat }) => packageChat);
  const groups = [
    ...groupByAge(found.filter(({ packageChat }) => !packageChat)),
    ...(packageChats.length ? [{ name: "Package chats", items: packageChats }] : []),
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
      <div className="flex items-center gap-2">
        <Link href={chatHref(null)} onClick={onOpen} className="flex min-h-11 flex-1 items-center gap-3 rounded-xl bg-muted px-3 text-[0.9375rem] font-semibold hover:bg-accent">
          <SquarePen aria-hidden className="size-5" /> New chat
        </Link>
        {close}
      </div>
      <form role="search" onSubmit={(event) => { event.preventDefault(); if (!words) return; onOpen(); router.push(searchUrl(words)); }}
        className="flex min-h-11 items-center gap-2 rounded-xl bg-muted ps-3 text-muted-foreground focus-within:outline-2 focus-within:outline-ring">
        <Search aria-hidden className="size-4 shrink-0" />
        <input type="search" aria-label="Search PRISM and your chats" placeholder="Search" value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden" />
        {query ? <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="grid size-11 cursor-pointer place-items-center rounded-xl hover:text-foreground"><X aria-hidden className="size-4" /></button> : null}
      </form>
      {words ? (
        <Link href={searchUrl(words)} onClick={onOpen} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-primary hover:bg-muted">
          <span className="min-w-0 flex-1"><strong className="block font-semibold wrap-anywhere">Search PRISM for “{words}”</strong><span className="text-muted-foreground">Projects, documents, lessons and people</span></span>
          <ArrowRight aria-hidden className="size-4 shrink-0" />
        </Link>
      ) : null}
      <nav aria-label="Chats" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
        {groups.length === 0 ? <p className="px-3 text-sm text-muted-foreground">{loading ? "Loading chats…" : needle ? "No chats have these words in their name." : "Your chats will appear here."}</p> : null}
        {groups.map(({ name, items }) => (
          <section key={name}>
            <h2 className="px-3 text-sm font-medium text-muted-foreground">{name}</h2>
            <ul className="mt-1 flex flex-col gap-0.5">
              {items.map(({ id, title }) => (
                <li key={id}>
                  <Link href={chatHref(id)} title={title} onClick={onOpen} aria-current={id === activeId ? "page" : undefined}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-[0.9375rem] hover:bg-muted aria-[current]:bg-muted aria-[current]:font-semibold pointer-coarse:py-3">
                    <span className="min-w-0 flex-1 truncate">{title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
    </div>
  );
}
