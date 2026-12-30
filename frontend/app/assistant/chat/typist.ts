const TICK = 30;

/** Up to where to show next: more when much is waiting, so that a long answer never takes much over a second, and whole words. */
export function nextStop(text: string, shown: number) {
  const end = shown + Math.max(4, Math.ceil((text.length - shown) / 14));
  const space = text.slice(end).search(/\s/);
  return space < 0 ? text.length : end + space;
}

/** Shows an answer at a steady pace, because its pieces come in bursts. At once for someone who wants less motion, and in a
    hidden tab, whose timers are slow. */
export function typist(show: (text: string) => void) {
  let text = "", shown = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let caughtUp = () => {};
  const rest = () => {
    clearInterval(timer);
    timer = undefined;
    caughtUp();
  };
  const step = () => {
    shown = document.hidden ? text.length : nextStop(text, shown);
    show(text.slice(0, shown));
    if (shown >= text.length) rest();
  };
  return {
    write(next: string) {
      if (!next.startsWith(text.slice(0, shown))) shown = 0;
      text = next;
      if (!text || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        shown = text.length;
        show(text);
        rest();
      } else timer ??= setInterval(step, TICK);
    },
    /** Resolves once everything is shown, or when `signal` stops it. */
    done(signal: AbortSignal) {
      return new Promise<void>((resolve) => {
        if (!timer || signal.aborted) return resolve();
        caughtUp = resolve;
        signal.addEventListener("abort", () => resolve(), { once: true });
      });
    },
    stop: () => clearInterval(timer),
  };
}
