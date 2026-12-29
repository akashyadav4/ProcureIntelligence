"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { chatHref } from "./chat/use-chat";

/** Opens the chat of an old workspace link (/workspace?view=chats&chat=…), which arrives here with its ID still in the address. */
export function OldChatLink() {
  const router = useRouter();
  const chat = useSearchParams().get("chat");
  useEffect(() => { if (chat) router.replace(chatHref(chat)); }, [chat, router]);
  return null;
}
