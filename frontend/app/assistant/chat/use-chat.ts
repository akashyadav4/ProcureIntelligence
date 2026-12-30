"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDemoProfile } from "@/app/workspace/demo-account/demo-storage";
import { connect } from "./chat-service";
import type { ChatService, Conversation, Feedback, Message } from "./chat-types";
import { typist } from "./typist";

export const chatHref = (id: string | null) => (id ? `/assistant/conversations/${encodeURIComponent(id)}` : "/assistant");
const NEW = "";

/** A question on its way, or one that got no answer. `id` is null until its conversation exists, and `arriving` is
    set from then until the address shows that conversation. */
export type Pending = { id: string | null; text: string; stage: string; answer?: string; arriving?: boolean; failed?: string };
type Connection = { service?: ChatService; error?: string };

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again.");

export function useChat() {
  const router = useRouter();
  const path = usePathname();
  const id = path.startsWith("/assistant/conversations/") ? decodeURIComponent(path.split("/")[3] ?? "") : null;

  const [connection, setConnection] = useState<Connection>({});
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [threads, setThreads] = useState<Record<string, Message[]>>({});
  const [loadError, setLoadError] = useState<{ id: string; text: string } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState("");
  const controller = useRef<AbortController | null>(null);
  const { service } = connection;

  const start = useCallback(() => connect().then(
    ({ service, conversations }) => { setThreads({}); setConversations(conversations); setConnection({ service }); },
    (error) => setConnection({ error: messageOf(error) }),
  ), []);
  // The saved chats belong to the account, so they load once it is known and again when it changes.
  const profile = useDemoProfile();
  const account = profile ? (profile.session.stores ? profile.session.profile?.id ?? "account" : "guest") : null;
  useEffect(() => {
    if (account === null) return;
    void start();
    return () => controller.current?.abort();
  }, [account, start]);

  // Another page can start a question here (/assistant?ask=About plan PL-001: ). The person finishes it and sends it.
  const asked = useSearchParams().get("ask");
  const [taken, setTaken] = useState<string | null>(null);
  if (asked !== taken) {
    setTaken(asked);
    if (asked && path === "/assistant") setDrafts((all) => ({ ...all, [NEW]: asked.slice(0, 1_000) }));
  }

  const loaded = id !== null && threads[id] !== undefined;
  const open = useCallback((chat: string) => service?.messages(chat).then(
    // A reply that arrived while this was loading is newer, so it stays.
    (messages) => { setLoadError(null); setThreads((all) => (all[chat] ? all : { ...all, [chat]: messages })); },
    (error) => setLoadError({ id: chat, text: messageOf(error) }),
  ), [service]);
  useEffect(() => { if (id !== null && !loaded) void open(id); }, [id, loaded, open]);

  if (pending?.arriving && pending.id === id) setPending({ ...pending, arriving: false });
  const working = pending !== null && !pending.failed;

  async function ask(text: string) {
    const question = text.trim();
    if (!question || !service || working || (id !== null && !loaded)) return;
    const abort = new AbortController();
    controller.current = abort;
    let chat = id;
    let destination: string | undefined;
    const typing = typist((answer) => setPending((now) => now && { ...now, answer }));
    setNotice("");
    setPending({ id: chat, text: question, stage: "" });
    try {
      if (chat === null) {
        const created = await service.create();
        chat = created.id;
        setThreads((all) => ({ ...all, [created.id]: [] }));
        setConversations((all) => [{ ...created, title: question }, ...all]);
        // Someone who opened another chat meanwhile stays there.
        const arriving = window.location.pathname === "/assistant";
        setPending((now) => now && { ...now, id: created.id, arriving });
        if (arriving) router.replace(chatHref(created.id));
      }
      const target = chat;
      const reply = await service.send(target, { text: question }, {
        stage: (stage) => setPending((now) => now && { ...now, stage }),
        draft: typing.write,
        text: (paragraph) => setPending((now) => now && { ...now, answer: [now.answer, paragraph].filter(Boolean).join("\n\n") }),
        open: (href) => { destination = href; },
        notice: setNotice,
      }, abort.signal);
      await typing.done(abort.signal);
      const asked: Message = { id: `asked-${reply.id}`, role: "user", text: question, created_at: reply.created_at };
      setThreads((all) => ({ ...all, [target]: [...(all[target] ?? []), asked, reply] }));
      setPending(null);
      service.list().then(setConversations, () => {});
      // Someone who opened another chat meanwhile stays there.
      const here = window.location.pathname;
      if (destination && (here === chatHref(target) || (id === null && here === chatHref(null)))) router.push(destination);
    } catch (error) {
      setPending((now) => now && { ...now, answer: undefined, failed: abort.signal.aborted ? "The answer was stopped." : messageOf(error) });
    } finally {
      typing.stop();
    }
  }

  async function rate(message: Message, value: Feedback) {
    if (!service || id === null || message.feedback === value) return;
    const mark = (feedback: Message["feedback"]) => setThreads((all) => ({ ...all, [id]: (all[id] ?? []).map((item) => (item.id === message.id ? { ...item, feedback } : item)) }));
    mark(value);
    try {
      await service.feedback(message.id, value);
      setNotice("Thank you for your feedback.");
    } catch (error) {
      mark(message.feedback);
      setNotice(messageOf(error));
    }
  }

  const key = id ?? NEW;
  return {
    id, service, conversations, working, saveError: profile?.saveError,
    pending: pending && (pending.id === id || (pending.arriving && id === null)) ? pending : null, notice, setNotice, ask, rate,
    connectError: connection.error,
    reconnect: () => { setConnection({}); void start(); },
    messages: id === null ? [] : threads[id],
    loadError: loadError && loadError.id === id ? loadError.text : null,
    reload: () => { if (id !== null) { setLoadError(null); void open(id); } },
    draft: drafts[key] ?? "",
    setDraft: (text: string | ((current: string) => string)) => setDrafts((all) => ({ ...all, [key]: typeof text === "string" ? text : text(all[key] ?? "") })),
    stop: () => controller.current?.abort(),
    dismiss: () => setPending(null),
  };
}
