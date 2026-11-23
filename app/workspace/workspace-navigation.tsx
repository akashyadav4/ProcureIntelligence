import { Folder, House, MessageSquare, MessagesSquare, SquarePen } from "lucide-react";
import Link from "next/link";
import { PrismMark } from "@/components/prism-mark";
import { Button } from "@/components/ui/button";

export type WorkspaceArea = "home" | "projects" | "chats";

export function chatUrl(id?: string) {
  return "/workspace?view=chats" + (id ? "&chat=" + encodeURIComponent(id) : "");
}

const destinations = [
  { id: "home", label: "Home", href: "/workspace?view=home", icon: House },
  { id: "projects", label: "Projects", href: "/workspace", icon: Folder },
  { id: "chats", label: "Chats", href: chatUrl(), icon: MessagesSquare },
];

export function WorkspaceRail({ area }: { area: WorkspaceArea }) {
  return <nav className="workspace-rail" aria-label="Workspace sections">
    {destinations.map(({ id, label, href, icon: Icon }) => (
      <Link key={id} href={href} aria-current={id === area ? "page" : undefined}>
        <Icon size={21} aria-hidden="true" /><span>{label}</span>
      </Link>
    ))}
  </nav>;
}

type HistoryItem = { id: string; title: string };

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

  return <nav className="workspace-nav workspace-chat-nav" aria-label="Chat history">
    <Link className="workspace-brand" href={chatUrl()} aria-label="PRISM Chats">
      <span className="workspace-brand-mark"><PrismMark /></span><span>PRISM</span>
    </Link>
    <Button className="workspace-new" type="button" onClick={onNew}><SquarePen size={16} aria-hidden="true" /> New chat</Button>
    <div className="workspace-nav-projects">
      {(chats.length > 0 || packageChats.length === 0) && <div className="workspace-nav-group">
        <h2>Chat history</h2>
        {chats.length ? list(chats) : <p>No chats yet.</p>}
      </div>}
      {!!packageChats.length && <div className="workspace-nav-group">
        <h2>Package chats</h2>
        {list(packageChats)}
      </div>}
    </div>
  </nav>;
}
