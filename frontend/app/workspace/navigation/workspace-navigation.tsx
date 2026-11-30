import { Folder, House, Sparkles, MessageSquare, MessagesSquare, SquarePen } from "lucide-react";
import Link from "next/link";
import type { Ref } from "react";
import { Button } from "@/components/ui/button";
import { DemoAccount } from "../demo-account/demo-account";

export type WorkspaceArea = "home" | "projects" | "chats";

export function chatUrl(id?: string) {
  return "/workspace?view=chats" + (id ? "&chat=" + encodeURIComponent(id) : "");
}

const destinations = [
  { id: "home", label: "Home", href: "/workspace?view=home", icon: House },
  { id: "projects", label: "Projects", href: "/workspace", icon: Folder },
  { id: "chats", label: "Chats", href: chatUrl(), icon: MessagesSquare },
];

export function WorkspaceLinks({ area, sidebarToggle, onShowPixie }: {
  area: WorkspaceArea;
  sidebarToggle?: { expanded: boolean; controls: string; trigger: Ref<HTMLButtonElement>; onClick: () => void };
  onShowPixie?: () => void;
}) {
  return <nav className="workspace-links" aria-label="Workspace sections">
    {destinations.map(({ id, label, href, icon: Icon }) => (
      id === area && sidebarToggle
        ? <button key={id} type="button" ref={sidebarToggle.trigger} aria-label={label} title={label} aria-current="page"
            aria-expanded={sidebarToggle.expanded} aria-controls={sidebarToggle.controls} onClick={sidebarToggle.onClick}>
            <Icon size={21} aria-hidden="true" />
          </button>
        : <Link key={id} href={href} aria-label={label} title={label} aria-current={id === area ? "page" : undefined}>
            <Icon size={21} aria-hidden="true" />
          </Link>
    ))}
    <div className="workspace-rail-footer">
      {onShowPixie && <button type="button" data-show-pixie aria-label="Show Pixie" title="Show Pixie" onClick={onShowPixie}><Sparkles size={21} aria-hidden="true" /></button>}
      <DemoAccount />
    </div>
  </nav>;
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
