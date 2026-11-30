import { useCallback, useEffect, useRef, useState } from "react";

export interface Recognition {
  lang: string;
  onaudiostart: (() => void) | null;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function trackVoiceCommand(
  session: Recognition,
  onStart: () => void,
  onFinish: (transcript: string, error?: string) => void,
) {
  let transcript = "";
  let audioStarted = false;
  let startTimer: ReturnType<typeof setTimeout> | undefined;
  let stopTimer: ReturnType<typeof setTimeout> | undefined;
  let finished = false;
  function detach() {
    if (finished) return false;
    finished = true;
    clearTimeout(startTimer);
    clearTimeout(stopTimer);
    session.onaudiostart = session.onend = session.onresult = session.onerror = null;
    return true;
  }
  session.onaudiostart = () => {
    audioStarted = true;
    clearTimeout(startTimer);
    onStart();
  };
  session.onresult = (event) => {
    const result = event.results[event.resultIndex];
    if (result?.isFinal) transcript = result[0]?.transcript.trim().slice(0, 1500) ?? "";
  };
  session.onerror = ({ error }) => {
    if (detach()) onFinish("", error);
  };
  session.onend = () => {
    if (detach()) onFinish(transcript, audioStarted || transcript ? undefined : "not-started");
  };

  function forceFinish() {
    if (!detach()) return;
    session.abort();
    onFinish(transcript, transcript ? undefined : "stop-timeout");
  }

  return {
    start() {
      startTimer = setTimeout(() => {
        if (!detach()) return;
        session.abort();
        onFinish("", "start-timeout");
      }, 20_000);
      session.start();
    },
    finish() {
      if (finished || stopTimer !== undefined) return;
      // Some browsers omit the end event after stop.
      stopTimer = setTimeout(forceFinish, 2000);
      try {
        session.stop();
      } catch {
        forceFinish();
      }
    },
    cancel() { if (detach()) session.abort(); },
  };
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const captureStatus = {
  starting: "Starting the microphone…",
  listening: "Listening…",
  finishing: "Processing voice input…",
};

export function usePixieVoiceInput(onCommand: (text: string) => void) {
  const capture = useRef<ReturnType<typeof trackVoiceCommand> | null>(null);
  const [phase, setPhase] = useState<keyof typeof captureStatus>();
  const [notice, setNotice] = useState("");

  const cancel = useCallback(() => {
    capture.current?.cancel();
    capture.current = null;
    setPhase(undefined);
    setNotice("");
  }, []);

  useEffect(() => () => { capture.current?.cancel(); }, []);

  function toggle() {
    if (capture.current) {
      if (phase === "starting") {
        cancel();
      } else if (phase !== "finishing") {
        setPhase("finishing");
        capture.current.finish();
      }
      return;
    }
    if (phase) return;

    setNotice("");
    const browser = window as SpeechWindow;
    const SpeechRecognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setNotice("Voice input is unavailable in this browser. You can type a message.");
      return;
    }

    try {
      const session = new SpeechRecognition();
      session.lang = document.documentElement.lang || navigator.language;
      capture.current = trackVoiceCommand(
        session,
        () => setPhase((current) => current === "starting" ? "listening" : current),
        (text, failure) => {
          capture.current = null;
          setPhase(undefined);
          if (text) onCommand(text);
          else if (failure === "not-allowed") {
            setNotice("This browser blocked microphone access. Check its microphone permissions.");
          } else if (failure === "service-not-allowed") {
            setNotice("Speech recognition is unavailable in this browser. Open PRISM in Chrome or Safari, or type a message.");
          } else if (failure === "start-timeout" || failure === "not-started" || failure === "audio-capture") {
            setNotice("The microphone did not start. Check that it is connected and that your browser can access it.");
          } else if (failure === "stop-timeout") {
            setNotice("Pixie could not finish transcribing. Try again or type a message.");
          } else if (failure && failure !== "no-speech") {
            setNotice("Voice input failed. Try again or type a message.");
          } else {
            setNotice("Pixie heard no speech. Try again or type a message.");
          }
        },
      );
      setPhase("starting");
      capture.current.start();
    } catch {
      cancel();
      setNotice("Could not start voice input. You can type a message.");
    }
  }

  return {
    toggle, cancel,
    starting: phase === "starting",
    active: phase === "listening",
    finishing: phase === "finishing",
    status: phase ? captureStatus[phase] : notice,
  };
}

export type PixieSpeech = {
  text: string;
  error: string;
  play: (text: string) => void;
  stop: () => void;
};

export function usePixieSpeech(): PixieSpeech {
  const active = useRef<(() => void) | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  const cancelActive = useCallback(() => {
    const cancel = active.current;
    active.current = null;
    cancel?.();
  }, []);

  useEffect(() => cancelActive, [cancelActive]);

  function stop() {
    cancelActive();
    setText("");
    setError("");
  }

  async function play(reply: string) {
    stop();
    const words = reply.replace(/\s*\[\d+\]/g, "").trim();
    if (!words) return;

    const controller = new AbortController();
    const unavailable = "Audio is unavailable. Read the reply in the chat.";
    let player: HTMLAudioElement | undefined;
    let url: string | undefined;
    let utterance: SpeechSynthesisUtterance | undefined;

    function cancel() {
      controller.abort();
      player?.pause();
      if (url) URL.revokeObjectURL(url);
      if (utterance) window.speechSynthesis.cancel();
    }

    function finish(message = "") {
      if (active.current !== cancel) return;
      cancelActive();
      setText("");
      setError(message);
    }

    function playBrowserVoice() {
      if (active.current !== cancel || utterance) return;
      player?.pause();
      try {
        utterance = new SpeechSynthesisUtterance(words);
        utterance.lang = document.documentElement.lang || navigator.language;
        utterance.onend = () => finish();
        utterance.onerror = () => finish(unavailable);
        window.speechSynthesis.speak(utterance);
      } catch {
        finish(unavailable);
      }
    }

    active.current = cancel;
    setText(reply);
    try {
      const response = await fetch("/api/pixie/speech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: words }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Pocket TTS is unavailable.");
      const audio = await response.blob();
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(audio);
      player = new Audio(url);
      player.onended = () => finish();
      player.onerror = playBrowserVoice;
      await player.play();
    } catch {
      playBrowserVoice();
    }
  }

  return { text, error, play, stop };
}
