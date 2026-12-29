import type { Metadata } from "next";
import { Suspense } from "react";
import { OldChatLink } from "./old-chat-link";

export const metadata: Metadata = { title: "Search and Chat | PRISM" };

/** A new chat. The layout draws it. */
export default function AssistantPage() {
  return <Suspense fallback={null}><OldChatLink /></Suspense>;
}
