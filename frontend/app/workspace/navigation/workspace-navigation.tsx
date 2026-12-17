import { MessageSquare, SquarePen } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export type WorkspaceArea = "home" | "projects" | "chats";

export function chatUrl(id?: string) {
  return "/workspace?view=chats" + (id ? "&chat=" + encodeURIComponent(id) : "");
}

export type HistoryItem = { id: string; title: string };

export function ChatHistory({ chats, packageChats, activeId, onNew }: {
  chats: HistoryItem[];
  packageChats: HistoryItem[];
  activeId: string;
  onNew: () => void;
}) {
  function list(items: HistoryItem[]) {
    return <ul>{items.map(({ id, title }) => <li key={id}>
      <Link href={chatUrl(id)} aria-current={id === activeId ? "page" : undefined} title={title}>
        <MessageSquare size={16} aria-hidden="true" /><span>{title}</span>
      </Link>
    </li>)}</ul>;
  }

  return <>
    <Button className="workspace-new" type="button" onClick={onNew}><SquarePen size={16} aria-hidden="true" /> New chat</Button>
    <nav className="workspace-nav-projects workspace-chat-history" aria-label="Chat history">
      {(chats.length > 0 || packageChats.length === 0) && <div className="workspace-nav-group">
        <h2>Chat history</h2>
        {chats.length ? list(chats) : <p>No chats yet.</p>}
      </div>}
      {!!packageChats.length && <div className="workspace-nav-group">
        <h2>Package chats</h2>
        {list(packageChats)}
      </div>}
    </nav>
  </>;
}
