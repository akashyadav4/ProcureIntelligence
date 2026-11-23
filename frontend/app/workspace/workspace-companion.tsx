"use client";

import { GripHorizontal, Maximize2, Minus } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { PrismCompanion } from "./prism-companion";
import { askQuestion } from "./ask-stream";
import { TenderConversation, type PendingTenderTurn, type TenderContext, type TenderTurn } from "./tender-conversation";

export function WorkspaceCompanion({ draft, history, saveTurn, projectId, packageId, inline = false }: {
  draft?: TenderContext & { conversation?: TenderTurn[] };
  history?: TenderTurn[];
  saveTurn?: (turn: TenderTurn) => void;
  inline?: boolean;
  projectId?: string;
  packageId?: string;
}) {
  const [chatMode, setChatMode] = useState<"minimized" | "compact" | "fullscreen">("minimized");
  const [selectedTurn, setSelectedTurn] = useState<number>();
  const [sessionTurns, setSessionTurns] = useState<TenderTurn[]>([]);
  const [pending, setPending] = useState<PendingTenderTurn>();
  const [notice, setNotice] = useState("");
  const [unread, setUnread] = useState(0);
  const request = useRef<AbortController | null>(null);
  const turns = [...(draft?.conversation ?? history ?? []), ...sessionTurns];
  const answering = !!pending && !pending.error;
  const chatOpen = chatMode !== "minimized";
  const [chatPosition, setChatPosition] = useState<{ x: number; y: number }>();
  const dragChat = useRef<{ id: number; x: number; y: number } | null>(null);
  const planner = useRef<HTMLDialogElement>(null);
  const parkPixie = useRef<((left: number, top: number) => void) | null>(null);
  const chatToggle = useRef<HTMLButtonElement>(null);
  const closeChat = useRef<HTMLButtonElement>(null);
  const inlineChat = useRef<HTMLDivElement>(null);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const panel = planner.current;
    if (!panel) return;
    if (panel.open) panel.close();
    if (chatMode === "fullscreen") panel.showModal();
    if (chatMode === "compact") panel.show();
    if (chatMode !== "minimized") closeChat.current?.focus();
  }, [chatMode]);

  function parkPixieAtChat() {
    if (chatMode !== "compact" || !planner.current?.open) return;
    const rect = planner.current.getBoundingClientRect();
    parkPixie.current?.(rect.left, rect.top);
  }

  function minimizeChat() {
    parkPixieAtChat();
    planner.current?.close();
    setChatMode("minimized");
    chatToggle.current?.focus();
  }

  async function send(question: string) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setSelectedTurn(undefined);
    setPending({ question, answer: "", status: "Searching the reports…" });

    const context = [
      projectId && `World Bank project ${projectId}`,
      packageId && `procurement package ${packageId}`,
      draft?.category && `draft category ${draft.category}`,
      draft?.method && `draft method ${draft.method}`,
      draft?.tenderDate && `planned tender date ${draft.tenderDate}`,
    ].filter(Boolean).join("; ");

    try {
      const result = await askQuestion(context ? `${question}\n\nContext: ${context}.` : question, controller.signal, (event) => {
        setPending((turn) => {
          if (!turn) return turn;
          return event.type === "stage"
            ? { ...turn, status: event.text }
            : { ...turn, answer: [turn.answer, event.text].filter(Boolean).join("\n\n") };
        });
      });
      if (controller.signal.aborted) return;

      const turn = { question, ...result };
      if (saveTurn && !notice) {
        try {
          saveTurn(turn);
        } catch {
          setSessionTurns((current) => [...current, turn]);
          setNotice("The answer stays in this tab because PRISM could not save it.");
        }
      } else {
        setSessionTurns((current) => [...current, turn]);
      }

      setPending(undefined);
      if (!inline && !planner.current?.open) setUnread((count) => count + 1);
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = error instanceof Error && !(error instanceof TypeError) && !(error instanceof SyntaxError)
          ? error.message
          : "Could not load the answer. Try again.";
        setPending((turn) => turn && { ...turn, error: message });
        if (!inline && !planner.current?.open) setUnread((count) => count + 1);
      }
    } finally {
      request.current = null;
    }
  }

  return (
    <div className={inline ? "workspace-companion workspace-companion-inline" : "workspace-companion"} ref={inlineChat}>
      <PrismCompanion buttonRef={chatToggle} positionRef={parkPixie} turns={turns} answering={answering} unread={unread} onOpenChat={(mode, turnIndex) => {
        setUnread(0);
        setSelectedTurn(turnIndex);
        if (inline) {
          inlineChat.current?.querySelector("textarea")?.focus();
          return;
        }
        const avatar = chatToggle.current?.getBoundingClientRect();
        if (avatar) setChatPosition({ x: avatar.left, y: avatar.top });
        setChatMode(mode);
      }}
        onSend={(question) => void send(question)} />
      {inline ? <TenderConversation inline planning={!!draft} turns={turns} pending={pending} notice={notice}
        selectedTurn={selectedTurn} onSend={(question) => void send(question)} visible />
        : <dialog ref={planner} className="package-planner" id="package-planner" aria-labelledby="tender-chat-title"
        data-mode={chatMode}
        style={chatPosition ? { "--chat-x": `${chatPosition.x}px`, "--chat-y": `${chatPosition.y}px` } as CSSProperties : undefined}
        onCancel={(event) => { event.preventDefault(); minimizeChat(); }}
        onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); minimizeChat(); } }}>
        <div className="package-planner-controls">
          {chatMode === "compact" && <button type="button" className="package-planner-grip" aria-label="Move chat with the mouse or arrow keys" title="Drag to move chat"
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0 || !planner.current) return;
              const rect = planner.current.getBoundingClientRect();
              dragChat.current = { id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const drag = dragChat.current;
              if (drag?.id === event.pointerId) setChatPosition({ x: event.clientX - drag.x, y: event.clientY - drag.y });
            }}
            onLostPointerCapture={() => { dragChat.current = null; }}
            onKeyDown={(event) => {
              const offset = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[event.key];
              const rect = planner.current?.getBoundingClientRect();
              if (!offset || !rect) return;
              event.preventDefault();
              setChatPosition({ x: rect.left + offset[0], y: rect.top + offset[1] });
            }}><GripHorizontal size={19} aria-hidden="true" /></button>}
          {chatMode === "compact" && <button type="button" aria-label="Expand chat to full screen" title="Expand chat to full screen" onClick={() => { parkPixieAtChat(); setChatMode("fullscreen"); }}><Maximize2 size={17} aria-hidden="true" /></button>}
          <button ref={closeChat} type="button" aria-label="Minimize chat panel" title="Minimize chat panel" onClick={minimizeChat}><Minus size={19} aria-hidden="true" /></button>
        </div>
        <TenderConversation planning={!!draft} turns={turns} pending={pending} notice={notice}
          selectedTurn={selectedTurn} onSend={(question) => void send(question)} visible={chatOpen} />
      </dialog>}
    </div>
  );
}
