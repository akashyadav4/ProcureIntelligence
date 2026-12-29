import styles from "./chat.module.css";

const stages: Record<string, string> = { searching: "Searching", writing: "Writing", checking: "Checking" };

// The assistant as a small robot. Decorative: the words beside it say what it does. Ported from Report FE.
function Robot({ working }: { working: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className={`shrink-0 fill-primary ${styles.robot} ${working ? `size-9 ${styles.working}` : "size-6"}`}>
      <g className={styles.body}>
        <path d="M16 7V4.5" className="stroke-primary" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="16" cy="3.4" r="1.9" className={styles.light} />
        <rect x="3.2" y="12.5" width="2.6" height="6" rx="1.3" />
        <rect x="26.2" y="12.5" width="2.6" height="6" rx="1.3" />
        <rect x="6" y="7" width="20" height="16" rx="5" />
        <rect x="8.6" y="10" width="14.8" height="9" rx="3.4" className="fill-card" />
        <g className={styles.eyes}>
          <rect x="11.6" y="12.3" width="2.4" height="4.4" rx="1.2" className={styles.eye} />
          <rect x="18" y="12.3" width="2.4" height="4.4" rx="1.2" className={styles.eye} />
        </g>
        <rect x="8.2" y="24.6" width="2.4" height="5" rx="1.2" className={styles.arm} />
        <rect x="21.4" y="24.6" width="2.4" height="5" rx="1.2" className={styles.arm} />
        <path d="M12 24.4h8v3.2a2.4 2.4 0 0 1-2.4 2.4h-3.2a2.4 2.4 0 0 1-2.4-2.4z" />
      </g>
    </svg>
  );
}

/** Who replies, and what it is doing: `stage` is set while it works. */
export function AssistantLine({ stage, time, sample }: { stage?: string; time?: string; sample?: boolean }) {
  const working = stage !== undefined;
  // Ask PRISM says its stages in words, with dots of its own.
  const word = stages[stage ?? ""] ?? (stage?.replace(/[….]+$/, "") || "Working");
  return (
    <div className="flex min-h-8 items-center gap-2">
      <Robot working={working} />
      {working ? (
        <p className="flex items-baseline gap-1.5 text-sm font-semibold">
          <span key={word} className={`inline-block ${styles.word}`}>{word}</span>
          <span aria-hidden className="flex gap-0.5">
            {[0, 1, 2].map((dot) => <span key={dot} className={`size-1 rounded-full bg-primary ${styles.dot}`} />)}
          </span>
        </p>
      ) : (
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          <span className="font-semibold">PRISM</span>
          {time ? <span className="text-xs text-muted-foreground">{time}</span> : null}
          {sample ? <span className="rounded-full bg-(--wb-warning-bg) px-2 py-0.5 text-xs font-semibold text-(--wb-warning)">Sample</span> : null}
        </p>
      )}
    </div>
  );
}
