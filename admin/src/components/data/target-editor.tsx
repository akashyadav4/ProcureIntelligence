"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { TargetArchitecture, TargetEdge, TargetNode, TargetStatus } from "@/lib/api/data";

// The forms of the Target diagram's edit mode: one for a card, one for an arrow. They change the draft only; the
// diagram's Save button writes the draft to docs/data/target-architecture.yaml (PUT /data/target).

export const STATUS_LABEL: Record<TargetStatus, string> = { have: "have", partial: "partial", missing: "missing" };

const field = "w-full rounded-md border border-line bg-surface px-2 py-1 text-xs";

function Text({ label, value, onChange, rows }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) {
  return (
    <label className="block space-y-1">
      <span className="text-ink-muted">{label}</span>
      {rows ? <textarea className={field} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
        : <input className={field} value={value} onChange={(e) => onChange(e.target.value)} />}
    </label>
  );
}

/** A new card's id: lower-case letters, digits and dashes (the backend's rule), unique in the draft. */
export function newId(label: string, taken: Set<string>): string {
  const base = (label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "card");
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
}

export function CardForm({ n, data, arrows, onChange, onDelete }: {
  n: TargetNode; data: TargetArchitecture; arrows: number;
  onChange: (n: TargetNode) => void; onDelete: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const set = (patch: Partial<TargetNode>) => onChange({ ...n, ...patch });
  return (
    <div className="space-y-2">
      <Text label="Name" value={n.label} onChange={(label) => set({ label })} />
      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className="text-ink-muted">Column</span>
          <select className={field} value={n.layer} onChange={(e) => set({ layer: e.target.value })}>
            {data.layers.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-ink-muted">Status</span>
          <select className={field} value={n.status} onChange={(e) => set({ status: e.target.value as TargetStatus })}>
            {(Object.keys(STATUS_LABEL) as TargetStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
      </div>
      <Text label="What it is" value={n.detail} onChange={(detail) => set({ detail })} rows={2} />
      <Text label="Today (what we have)" value={n.today} onChange={(today) => set({ today })} rows={2} />
      <Text label="Missing (for the end state)" value={n.missing} onChange={(missing) => set({ missing })} rows={2} />
      <Text label="Includes (comma-separated)" value={n.items.join(", ")}
            onChange={(v) => set({ items: v.split(",").map((s) => s.trimStart()) })} />
      <Text label="Design document (path in the repository, optional)" value={n.doc ?? ""} onChange={(doc) => set({ doc })} />
      <p className="text-ink-muted">Id: <span className="font-mono">{n.id}</span></p>
      {confirm ? (
        <div className="space-y-2 rounded-md border border-risk-high p-2">
          <p>Delete this card{arrows ? ` and its ${arrows} arrow${arrows === 1 ? "" : "s"}` : ""}? It is removed from the draft; nothing is saved until you press Save.</p>
          <div className="flex gap-2">
            <Button size="xs" variant="outline" onClick={() => setConfirm(false)}>Keep it</Button>
            <Button size="xs" variant="destructive" onClick={onDelete}>Delete</Button>
          </div>
        </div>
      ) : (
        <Button size="xs" variant="outline" onClick={() => setConfirm(true)}>Delete card</Button>
      )}
    </div>
  );
}

export function ArrowForm({ e, name, onChange, onDelete }: {
  e: TargetEdge; name: (id: string) => string; onChange: (e: TargetEdge) => void; onDelete: () => void;
}) {
  return (
    <div className="space-y-2">
      <p><span className="text-ink-muted">From</span> {name(e.from)} <span className="text-ink-muted">to</span> {name(e.to)}</p>
      <Text label="Label (optional, e.g. feeds, writes)" value={e.label} onChange={(label) => onChange({ ...e, label })} />
      <Button size="xs" variant="outline" onClick={onDelete}>Delete arrow</Button>
    </div>
  );
}
