"use client";

import { ArrowUp, Maximize2, MessageSquare, Mic, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export function CompanionComposer({ mode, draft, answering, onDraft, onSend, onClose, onOpenChat }: {
  mode: "message" | "voice";
  draft: string;
  answering: boolean;
  onDraft: (draft: string) => void;
  onSend: (question: string) => void;
  onClose: () => void;
  onOpenChat: (mode: "compact" | "fullscreen") => void;
}) {
  const recognition = useRef<Recognition | null>(null);
  const mic = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (mode === "voice") mic.current?.focus();
    else input.current?.focus();
    return () => {
      const session = recognition.current;
      if (!session) return;
      session.onend = session.onresult = session.onerror = null;
      session.abort();
      recognition.current = null;
    };
  }, [mode]);

  function toggleVoice() {
    if (recognition.current) {
      recognition.current.stop();
      setVoiceStatus("Finishing dictation…");
      return;
    }
    const browser = window as SpeechWindow;
    const SpeechRecognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceStatus("Dictation is unavailable in this browser. You can type your message.");
      return;
    }

    const session = new SpeechRecognition();
    session.lang = document.documentElement.lang || navigator.language;
    session.onresult = (event) => {
      const text = event.results[0]?.[0]?.transcript.trim();
      if (!text) return;
      const command = text.toLowerCase().replace(/[.!?]+$/, "");
      if (command === "open chat" || command === "full screen") {
        onOpenChat(command === "full screen" ? "fullscreen" : "compact");
        return;
      }
      const currentDraft = input.current?.value.trim() ?? "";
      onDraft([currentDraft, text].filter(Boolean).join(" ").slice(0, 1500));
      setVoiceStatus("Review your transcription before sending.");
      input.current?.focus();
    };
    session.onerror = (event) => {
      setVoiceStatus(event.error === "not-allowed" || event.error === "service-not-allowed"
        ? "Allow microphone access in your browser to dictate."
        : "Could not recognize speech. Try again or type your message.");
    };
    session.onend = () => {
      recognition.current = null;
      setListening(false);
      setVoiceStatus((status) => status.startsWith("Listening") || status === "Finishing dictation…" ? "No speech was captured. Try again or type your message." : status);
    };
    try {
      session.start();
      recognition.current = session;
      setListening(true);
      setVoiceStatus("Listening. Say a message, ‘open chat’, or ‘full screen’.");
    } catch {
      setVoiceStatus("Could not start dictation. You can type your message.");
    }
  }

  return <section id="prism-quick-chat" aria-label={mode === "voice" ? "Voice input" : "Quick message"} className="prism-quick-chat" data-mode={mode} onKeyDown={(event) => {
    if (event.key === "Escape") { event.stopPropagation(); onClose(); }
  }}>
    {mode === "voice" && <div className="prism-quick-header">
      <strong>{mode === "voice" ? "Voice input" : "Message Pixie"}</strong>
      <div>
        <button type="button" title="Open chat panel" aria-label="Open chat panel" onClick={() => onOpenChat("compact")}><MessageSquare size={16} aria-hidden="true" /></button>
        <button type="button" title="Open full-screen chat" aria-label="Open full-screen chat" onClick={() => onOpenChat("fullscreen")}><Maximize2 size={16} aria-hidden="true" /></button>
        <button type="button" title="Close quick chat" aria-label="Close quick chat" onClick={onClose}><X size={17} aria-hidden="true" /></button>
      </div>
    </div>}
    <form className="prism-quick-form" onSubmit={(event) => {
      event.preventDefault();
      if (!draft.trim() || listening || answering) return;
      try { onSend(draft.trim()); setError(""); } catch { setError("Could not save the message. Try again."); }
    }}>
      <input ref={input} aria-label="Quick message" placeholder="Ask about this package…" value={draft} maxLength={1500} onChange={(event) => onDraft(event.target.value)} />
      {mode === "voice" && <button ref={mic} type="button" aria-label={listening ? "Stop dictation" : "Start voice input"} aria-pressed={listening}
        title={listening ? "Stop dictation" : "Dictate with your browser’s speech service"} onClick={toggleVoice}>
        {listening ? <Square size={16} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
      </button>}
      <button type="submit" className="prism-quick-send" aria-label="Send quick message" disabled={!draft.trim() || listening || answering}><ArrowUp size={18} aria-hidden="true" /></button>
    </form>
    <p className="prism-quick-status" role="status">{voiceStatus || (mode === "voice" ? "Select the microphone to dictate using your browser." : "")}</p>
    {error && <p className="workspace-error" role="alert">{error}</p>}
  </section>;
}
