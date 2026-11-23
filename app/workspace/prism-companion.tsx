"use client";

import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type RefObject } from "react";
import { AudioLines, Bell, Maximize2, MessageSquare, SquarePen, X } from "lucide-react";
import { CompanionComposer } from "./companion-composer";
import type { TenderTurn } from "./tender-conversation";

let placement: { x: number; y: number } | undefined;

export function PixieAvatar() {
  return (
    <span className="pixie-avatar" aria-hidden="true">
      <span className="pixie-prism-side" />
      <span className="pixie-prism-face" />
      <span className="pixie-eyes"><i /><i /></span>
    </span>
  );
}

export function PrismCompanion({ buttonRef, positionRef, turns, answering, unread, onSend, onOpenChat }: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  positionRef: RefObject<((left: number, top: number) => void) | null>;
  turns: TenderTurn[];
  answering: boolean;
  unread: number;
  onSend: (question: string) => void;
  onOpenChat: (mode: "compact" | "fullscreen", turnIndex?: number) => void;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(placement);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [panel, setPanel] = useState<"message" | "voice" | "notifications" | null>(null);
  const [draft, setDraft] = useState("");
  const replyNotice = answering ? "Answering…" : unread > 0 ? `${unread} new ${unread === 1 ? "update" : "updates"}` : "";
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  useEffect(() => {
    if (!panel && !toolsOpen) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && anchor.current?.contains(event.target)) return;
      setPanel(null);
      setToolsOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [panel, toolsOpen]);

  function move(left: number, top: number) {
    const dock = anchor.current?.parentElement;
    const button = buttonRef.current;
    if (!dock || !button) return;
    const rangeX = Math.max(1, dock.clientWidth - button.offsetWidth - 16);
    const rangeY = Math.max(1, dock.clientHeight - button.offsetHeight - 16);
    placement = { x: Math.min(1, Math.max(0, (left - 8) / rangeX)), y: Math.min(1, Math.max(0, (top - 8) / rangeY)) };
    setPosition(placement);
  }

  useImperativeHandle(positionRef, () => move);

  const style = position ? {
    "--companion-x": position.x,
    "--companion-top": `calc(8px + ${position.y} * var(--avatar-travel-y))`,
  } as CSSProperties : undefined;

  function closeQuickChat() {
    setPanel(null);
    buttonRef.current?.focus();
  }

  function openChat(mode: "compact" | "fullscreen", turnIndex?: number) {
    setPanel(null);
    setToolsOpen(false);
    onOpenChat(mode, turnIndex);
  }

  return <div className="prism-companion-dock" style={style}>
  <div ref={anchor} className="prism-companion-anchor" data-tools-open={toolsOpen} data-panel-open={panel !== null}
    onKeyDown={(event) => {
    if (event.key !== "Escape" || panel) return;
    setToolsOpen(false);
    buttonRef.current?.focus();
  }}>
  <button ref={buttonRef} className="prism-companion" type="button"
    aria-controls="pixie-actions" aria-label={replyNotice ? `Pixie, ${replyNotice}` : "Pixie"}
    aria-describedby="prism-companion-instructions"
    onPointerDown={(event) => {
      if (!event.isPrimary || event.button !== 0) return;
      const button = event.currentTarget;
      const rect = button.getBoundingClientRect();
      suppressClick.current = false;
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: anchor.current?.offsetTop ?? rect.top, moved: false };
      button.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      const start = drag.current;
      if (!start || start.id !== event.pointerId) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      if (!start.moved && Math.hypot(x, y) < 6) return;
      start.moved = true;
      suppressClick.current = true;
      move(start.left + x, start.top + y);
    }}
    onLostPointerCapture={(event) => { if (drag.current?.id === event.pointerId) drag.current = null; }}
    onClick={(event) => {
      if (event.detail && suppressClick.current) return;
      if (panel) closeQuickChat();
      else setToolsOpen(!toolsOpen);
    }}
    onKeyDown={(event) => {
      const x = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const y = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (!x && !y) return;
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      move(rect.left + 24 * x, (anchor.current?.offsetTop ?? rect.top) + 24 * y);
    }}>
    <span className="pixie-grip" aria-hidden="true" />
    <PixieAvatar />
    <span className="sr-only" id="prism-companion-instructions">Drag or use the arrow keys to move Pixie. Press Enter to reveal Pixie’s actions.</span>
  </button>
  {replyNotice && !panel && <span className="pixie-activity" aria-hidden="true">{replyNotice}</span>}
  <span className="sr-only" role="status">{replyNotice}</span>
  <div id="pixie-actions" className="pixie-actions" role="group" aria-label="Pixie actions" hidden={panel !== null}>
    <button type="button" title="Write a message" aria-label="Write a message" onClick={() => setPanel("message")}><SquarePen size={19} aria-hidden="true" /></button>
    <button type="button" title="Voice input" aria-label="Voice input" onClick={() => setPanel("voice")}><AudioLines size={20} aria-hidden="true" /></button>
    <button type="button" title="Notifications" aria-label={replyNotice ? `Notifications, ${replyNotice}` : "Notifications"} onClick={() => setPanel("notifications")}>
      <Bell size={19} aria-hidden="true" />{unread > 0 && <span className="pixie-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
    </button>
  </div>
  {(panel === "message" || panel === "voice") && <CompanionComposer key={panel} mode={panel} draft={draft} onDraft={setDraft} onClose={closeQuickChat}
    answering={answering} onSend={(question) => { onSend(question); setDraft(""); openChat("compact"); }} onOpenChat={openChat} />}
  {panel === "notifications" && <section className="prism-quick-chat" aria-label="Pixie notifications" onKeyDown={(event) => {
    if (event.key === "Escape") { event.stopPropagation(); closeQuickChat(); }
  }}>
    <div className="prism-quick-header"><strong>Notifications</strong><div>
      <button type="button" title="Open chat panel" aria-label="Open chat panel" onClick={() => openChat("compact")}><MessageSquare size={16} aria-hidden="true" /></button>
      <button type="button" title="Open full-screen chat" aria-label="Open full-screen chat" onClick={() => openChat("fullscreen")}><Maximize2 size={16} aria-hidden="true" /></button>
      <button autoFocus type="button" title="Close notifications" aria-label="Close notifications" onClick={closeQuickChat}><X size={17} aria-hidden="true" /></button>
    </div></div>
    {turns.length ? <ul className="pixie-reply-history">
      {turns.map((turn, index) => ({ turn, index })).reverse().map(({ turn, index }) => (
        <li key={index}><button className="prism-reply-link" type="button" onClick={() => openChat("compact", index)}>
          <strong>{turn.question}</strong><span>{turn.answer}</span>
        </button></li>
      ))}
    </ul> : <p className="prism-quick-status">{replyNotice || "No replies yet."}</p>}
  </section>}
  </div>
  </div>;
}
