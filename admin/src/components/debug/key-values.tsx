// A stage's settings or summary as a two-column list. Values are whatever the backend sent: text, numbers, lists or
// small objects (shown as compact JSON).
export function KeyValues({ values, empty = "Nothing recorded." }: { values?: Record<string, unknown> | null; empty?: string }) {
  const entries = Object.entries(values ?? {});
  if (entries.length === 0) return <p className="text-sm text-ink-muted">{empty}</p>;
  return (
    <dl className="grid grid-cols-[minmax(8rem,14rem)_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-muted">{k}</dt>
          <dd className="min-w-0 break-words">{show(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function show(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "number") return v.toLocaleString();
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (Array.isArray(v) && v.every((x) => typeof x !== "object")) return v.join(", ");
  return JSON.stringify(v);
}
