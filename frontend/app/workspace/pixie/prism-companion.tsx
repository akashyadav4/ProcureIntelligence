"use client";

import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type RefObject } from "react";
import Image from "next/image";
import { AudioLines, Bell, Ellipsis, EyeOff, MessageSquare, Settings, Square, SquarePen, X } from "lucide-react";
import { CompanionComposer } from "./companion-composer";
import { updatePixiePreferences, type PixiePreferences } from "./workspace-chats";
import type { HistoryItem } from "../navigation/workspace-navigation";
import { usePixieVoiceInput, type PixieSpeech } from "./pixie-voice";

let placement: { x: number; y: number } | undefined;

export function PixieAvatar() {
  return <Image className="pixie-avatar" src="/prism/pixie-paper-sprite.webp"
    alt="" width={240} height={240} unoptimized draggable={false} />;
}

export function PrismCompanion({ buttonRef, positionRef, answering, unread, onSend, onOpenChat, preferences, speech, chats, activeChatId, onSelectChat, onNewChat }: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  positionRef: RefObject<((left: number, top: number) => void) | null>;
  preferences: PixiePreferences;
  speech?: PixieSpeech;
  chats: HistoryItem[];
  activeChatId?: string;
  onSelectChat?: (id: string) => void;
  onNewChat?: () => void;
  answering: boolean;
  unread: number;
  onSend: (question: string, spoken?: boolean) => void;
  onOpenChat: (mode: "compact" | "fullscreen") => void;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(placement);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [panel, setPanel] = useState<"message" | "history" | "options" | "hold" | "settings" | null>(null);
  const [draft, setDraft] = useState("");
  const replyNotice = speech?.text ? "Speaking…" : answering ? "Answering…" : unread > 0 ? `${unread} new ${unread === 1 ? "update" : "updates"}` : "";
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const voice = usePixieVoiceInput((text) => {
    const command = text.toLowerCase().replace(/[.!?]+$/, "");
    if (command === "open chat" || command === "full screen") {
      openChat(command === "full screen" ? "fullscreen" : "compact");
    } else {
      onSend(text, true);
    }
  });
  const cancelVoice = voice.cancel;
  const activity = voice.status || replyNotice;
  const voiceLabel = voice.starting ? "Cancel microphone startup"
    : voice.active ? "Finish voice input"
      : voice.finishing ? "Processing voice input" : "Voice input";

  useEffect(() => () => clearTimeout(holdTimer.current), []);

  useEffect(() => {
    if (!panel && !toolsOpen) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && anchor.current?.contains(event.target)) return;
      cancelVoice();
      setPanel(null);
      setToolsOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [panel, toolsOpen, cancelVoice]);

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

  function showPanel(next: typeof panel) {
    cancelVoice();
    setPanel(next);
  }

  function openChat(mode: "compact" | "fullscreen") {
    setPanel(null);
    setToolsOpen(false);
    onOpenChat(mode);
  }

  function chooseChat(id: string) {
    if (id === activeChatId) openChat("compact");
    else onSelectChat?.(id);
  }

  return <div className="prism-companion-dock" style={style}>
  <div ref={anchor} className="prism-companion-anchor" data-tools-open={toolsOpen} data-panel-open={panel !== null}
    onKeyDown={(event) => {
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      event.preventDefault();
      showPanel("hold");
    }
    if (event.key !== "Escape") return;
    if (voice.status) {
      cancelVoice();
      return;
    }
    if (panel) closeQuickChat();
    else {
      setToolsOpen(false);
      buttonRef.current?.focus();
    }
  }}>
  <button ref={buttonRef} className="prism-companion" type="button"
    data-listening={voice.active}
    data-reply-ready={unread > 0 && !answering && !speech?.text && !voice.status}
    aria-controls={speech?.text ? undefined : "pixie-actions"}
    aria-label={speech?.text ? "Stop Pixie speech" : replyNotice ? `Pixie, ${replyNotice}` : "Pixie"}
    aria-describedby={speech?.text ? undefined : "prism-companion-instructions"}
    onPointerDown={(event) => {
      if (!event.isPrimary || event.button !== 0) return;
      const button = event.currentTarget;
      const rect = button.getBoundingClientRect();
      suppressClick.current = false;
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: anchor.current?.offsetTop ?? rect.top, moved: false };
      button.setPointerCapture(event.pointerId);
      if (!speech?.text && !voice.active && !voice.starting) holdTimer.current = setTimeout(() => {
        suppressClick.current = true;
        setPanel("hold");
      }, 500);
    }}
    onPointerMove={(event) => {
      const start = drag.current;
      if (!start || start.id !== event.pointerId) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      if (!start.moved && Math.hypot(x, y) < 6) return;
      clearTimeout(holdTimer.current);
      start.moved = true;
      suppressClick.current = true;
      move(start.left + x, start.top + y);
    }}
    onPointerUp={() => clearTimeout(holdTimer.current)}
    onLostPointerCapture={(event) => {
      clearTimeout(holdTimer.current);
      if (drag.current?.id === event.pointerId) drag.current = null;
    }}
    onContextMenu={(event) => {
      event.preventDefault();
      clearTimeout(holdTimer.current);
      showPanel("hold");
    }}
    onClick={(event) => {
      if (event.detail > 1 || (event.detail && suppressClick.current)) return;
      if (speech?.text) speech.stop();
      else if (voice.active || voice.starting) cancelVoice();
      else if (panel) closeQuickChat();
      else setToolsOpen(!toolsOpen);
    }}
    onDoubleClick={() => {
      if (!suppressClick.current && !speech?.text) showPanel("options");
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
    <span className="sr-only" id="prism-companion-instructions">Drag or use the arrow keys to move Pixie. Press Enter for actions. Hold to open the avatar menu, or press Shift+F10.</span>
  </button>
  {activity && !panel && <span className="pixie-activity" data-feedback={voice.status || answering || speech?.text ? "" : undefined} aria-hidden="true">{activity}</span>}
  <span className="sr-only" role="status">{activity}</span>
  <div id="pixie-actions" className="pixie-actions" role="group" aria-label="Pixie actions" hidden={panel !== null}>
    <button type="button" title="Write a message" aria-label="Write a message" onClick={() => showPanel("message")}><SquarePen size={19} aria-hidden="true" /></button>
    <button type="button" title={voiceLabel}
      aria-label={voiceLabel} data-recording={voice.active}
      disabled={voice.finishing || answering} onClick={() => {
        if (!voice.active && !voice.starting) speech?.stop();
        setToolsOpen(true);
        voice.toggle();
      }}>
      {voice.active || voice.starting ? <Square size={16} aria-hidden="true" /> : <AudioLines size={20} aria-hidden="true" />}
    </button>
    <button type="button" title="Chat history" aria-label={unread ? `Chat history, ${unread} new replies` : "Chat history"} onClick={() => showPanel("history")}>
      <Bell size={19} aria-hidden="true" />{unread > 0 && <span className="pixie-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
    </button>
    <button type="button" title="Pixie options" aria-label="Pixie options" onClick={() => showPanel("options")}><Ellipsis size={19} aria-hidden="true" /></button>
  </div>
  {panel === "message" && <CompanionComposer draft={draft} onDraft={setDraft} onClose={closeQuickChat}
    answering={answering} onSend={(question) => { onSend(question); setDraft(""); openChat("compact"); }} />}
  {panel === "history" && <section className="prism-quick-chat" aria-label="Pixie chat history">
    <div className="prism-quick-header"><strong>Chats</strong><div>
      {onNewChat && <button type="button" title="New chat" aria-label="New chat" onClick={onNewChat}><SquarePen size={17} aria-hidden="true" /></button>}
      <button type="button" title="Open current chat" aria-label="Open current chat" onClick={() => openChat("compact")}><MessageSquare size={16} aria-hidden="true" /></button>
      <button autoFocus type="button" title="Close chat history" aria-label="Close chat history" onClick={closeQuickChat}><X size={17} aria-hidden="true" /></button>
    </div></div>
    {chats.length ? <ul className="pixie-reply-history">
      {chats.map(({ id, title }) => <li key={id}>
        <button className="prism-reply-link" type="button" aria-current={id === activeChatId ? "true" : undefined} onClick={() => chooseChat(id)}>
          <strong>{title}</strong>{id === activeChatId && <span>Current chat</span>}
        </button>
      </li>)}
    </ul> : <p className="prism-quick-status">No saved chats yet.</p>}
  </section>}
  {(panel === "options" || panel === "hold" || panel === "settings") && <section className="prism-quick-chat prism-avatar-settings" aria-label={panel === "settings" ? "Pixie settings" : "Pixie options"}>
    {panel === "settings" ? <>
      <div className="prism-quick-header"><strong>Pixie settings</strong>
        <button type="button" aria-label="Close Pixie settings" onClick={closeQuickChat}><X size={17} aria-hidden="true" /></button>
      </div>
      <label className="prism-voice-setting">
        <input autoFocus type="checkbox" checked={preferences.voiceReplies} onChange={(event) => {
          if (!event.currentTarget.checked) speech?.stop();
          updatePixiePreferences({ voiceReplies: event.currentTarget.checked });
        }} />
        <span><strong>Speak replies</strong><small>Read Pixie’s replies to voice messages aloud.</small></span>
      </label>
    </> : <>
      {panel === "options" && onNewChat && <button autoFocus type="button" className="prism-avatar-option" onClick={onNewChat}><SquarePen size={16} aria-hidden="true" />New chat</button>}
      <button autoFocus={panel === "hold" || !onNewChat} type="button" className="prism-avatar-option" onClick={() => setPanel("settings")}><Settings size={16} aria-hidden="true" />Settings</button>
      {panel === "hold" && <button type="button" className="prism-avatar-option" onClick={() => {
        setPanel(null);
        setToolsOpen(false);
        updatePixiePreferences({ miniHidden: true });
        requestAnimationFrame(() => document.querySelector<HTMLButtonElement>("[data-show-pixie]")?.focus());
      }}><EyeOff size={16} aria-hidden="true" />Hide mini avatar</button>}
    </>}
  </section>}
  </div>
  </div>;
}
