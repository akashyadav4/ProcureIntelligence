import { useSyncExternalStore } from "react";
import type { TenderTurn } from "./tender-conversation";
import { chatsKey as storageKey, preferencesKey } from "../demo-account/demo-state";
import { isDemoSignedIn, readUserValue, writeUserValue } from "../demo-account/demo-storage";

export type ChatIdentity = { id: string; projectId?: string; packageId?: string; workspaceProjectId?: string; workspacePackageId?: string };
/** `updatedAt` is missing on chats saved before the chat page needed it. */
export type SavedChat = ChatIdentity & { title: string; turns: TenderTurn[]; updatedAt?: string };

export type PixiePreferences = { chatId: string; voiceReplies: boolean; miniHidden: boolean };
const defaults: PixiePreferences = { chatId: "workspace", voiceReplies: true, miniHidden: false };
let sessionPreferences: string | undefined;

function readPreferenceSnapshot() {
  try {
    return (isDemoSignedIn() ? undefined : sessionPreferences) ?? readUserValue(preferencesKey) ?? "{}";
  } catch {
    return sessionPreferences ?? "{}";
  }
}

function readPreferences(raw: string): PixiePreferences {
  try {
    const saved = JSON.parse(raw);
    return {
      chatId: typeof saved.chatId === "string" && saved.chatId ? saved.chatId : defaults.chatId,
      voiceReplies: typeof saved.voiceReplies === "boolean" ? saved.voiceReplies : defaults.voiceReplies,
      miniHidden: typeof saved.miniHidden === "boolean" ? saved.miniHidden : defaults.miniHidden,
    };
  } catch {
    return defaults;
  }
}

export function getPixiePreferences() {
  return readPreferences(readPreferenceSnapshot());
}

export function usePixiePreferences() {
  return readPreferences(useSyncExternalStore(subscribe, readPreferenceSnapshot, () => "{}"));
}

export function updatePixiePreferences(changes: Partial<PixiePreferences>) {
  const current = readPreferenceSnapshot();
  const next = JSON.stringify({ ...readPreferences(current), ...changes });
  if (next === current) return;
  try {
    writeUserValue(preferencesKey, next);
    sessionPreferences = undefined;
  } catch {
    sessionPreferences = next;
  }
  window.dispatchEvent(new Event(storageKey));
}

function readSnapshot() {
  try {
    return readUserValue(storageKey) ?? "[]";
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === preferencesKey || event.key === null) listener();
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

export function readSavedChats(snapshot = readSnapshot()) {
  try {
    return readChats(snapshot);
  } catch {
    return [];
  }
}

export function useWorkspaceChats() {
  return readSavedChats(useSyncExternalStore(subscribe, readSnapshot, () => "[]"));
}

export function saveChatTurn(identity: ChatIdentity, turn: TenderTurn) {
  const chats = readChats(readSnapshot());
  const existing = chats.find((chat) => chat.id === identity.id);
  const updated: SavedChat = {
    ...identity,
    title: existing?.title ?? turn.question.replace(/\s+/g, " ").slice(0, 120),
    turns: [...(existing?.turns ?? []), turn],
    updatedAt: new Date().toISOString(),
  };
  writeUserValue(storageKey, JSON.stringify([updated, ...chats.filter((chat) => chat.id !== identity.id)]));
  window.dispatchEvent(new Event(storageKey));
}
