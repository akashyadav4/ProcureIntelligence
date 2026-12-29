"use client";

import { SquarePen } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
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

/** The chats, newest first. Search is hidden for now (see next.config.ts).
    Soft pills with no lines round them, after Report FE's chat sidebar. `close` is the button that closes it. */
export function ChatSidebar({ conversations, activeId, loading, close, onOpen }: { conversations: Conversation[]; activeId: string | null; loading: boolean; close: ReactNode; onOpen: () => void }) {
  const packageChats = conversations.filter(({ packageChat }) => packageChat);
  const groups = [
    ...groupByAge(conversations.filter(({ packageChat }) => !packageChat)),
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
      <nav aria-label="Chats" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
        {groups.length === 0 ? <p className="px-3 text-sm text-muted-foreground">{loading ? "Loading chats…" : "Your chats will appear here."}</p> : null}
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
