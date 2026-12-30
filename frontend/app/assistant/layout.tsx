import { Suspense } from "react";
import { SiteHeader } from "@/components/landing/site-shell";
import { ChatScreen } from "./chat/chat-screen";

/* The chat lives in the layout, so it stays as it is when the address changes from a new chat to its conversation. */
export default function AssistantLayout({ children }: LayoutProps<"/assistant">) {
  return (
    <div className="flex h-dvh flex-col" data-colors="wb">
      <SiteHeader />
      <Suspense fallback={<p role="status" className="m-auto text-muted-foreground">Loading…</p>}>
        <ChatScreen>{children}</ChatScreen>
      </Suspense>
    </div>
  );
}
