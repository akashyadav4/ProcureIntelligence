import { useSyncExternalStore } from "react";
import type { TenderTurn } from "./tender-conversation";

export type ChatIdentity = { id: string; projectId?: string; packageId?: string };
export type SavedChat = ChatIdentity & { title: string; turns: TenderTurn[] };

const storageKey = "prism-chats-v1";

function readSnapshot() {
  try {
    return window.localStorage.getItem(storageKey) ?? "[]";
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) listener();
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener(storageKey, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(storageKey, listener);
  };
}

function readChats(raw: string | null): SavedChat[] {
  if (raw === null) throw new Error("Chat storage is unavailable.");
  const chats = JSON.parse(raw);
  if (!Array.isArray(chats) || chats.some((chat) => typeof chat?.id !== "string" ||
    typeof chat.title !== "string" || !Array.isArray(chat.turns))) {
    throw new Error("Chat storage is unreadable.");
  }
  return chats;
}

export function useWorkspaceChats() {
  const snapshot = useSyncExternalStore(subscribe, readSnapshot, () => "[]");
  try {
    return readChats(snapshot);
  } catch {
    return [];
  }
}

export function saveChatTurn(identity: ChatIdentity, turn: TenderTurn) {
  const chats = readChats(readSnapshot());
  const existing = chats.find((chat) => chat.id === identity.id);
  const updated: SavedChat = {
    ...identity,
    title: existing?.title ?? turn.question.replace(/\s+/g, " ").slice(0, 120),
    turns: [...(existing?.turns ?? []), turn],
  };
  window.localStorage.setItem(storageKey, JSON.stringify([updated, ...chats.filter((chat) => chat.id !== identity.id)]));
  window.dispatchEvent(new Event(storageKey));
}
