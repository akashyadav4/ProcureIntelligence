"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { AnswerBlocks } from "@/app/assistant/chat/answer-blocks";
import type { AnswerBlock } from "@/app/assistant/chat/chat-types";
import { messageOf } from "@/lib/api-client";
import { datasets, queryResultSchema, send, type Dataset, type ReportBlock } from "../shared/contract";
import { Field } from "../shared/guide";
import styles from "../shared/spaces.module.css";
import { Pending } from "../shared/ui";

/* The contract does not list the measures and groups a dataset has, so these are the ones its examples and the wireframe use. */
const measures = { duration_months: "Average duration", contract_count: "Number of contracts", bidders: "Average bidders" };
const groups = { method: "Method", sector: "Sector", supplier: "Supplier", country: "Country" };

/** One chart, table or text of a report. */
export function BlockView({ block, onRemove }: { block: ReportBlock; onRemove?: () => void }) {
  const { type, dataset, measure, group_by: group, period } = block;
  const [state, setState] = useState<{ view?: AnswerBlock; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const drawn = type === "chart" || type === "table";
  useEffect(() => {
    if (!drawn || !dataset || !measure || !group) return;
    let current = true;
    send("POST", "data-queries", queryResultSchema, { dataset, measure, group_by: group, ...(period && { period }) }).then(
      ({ data }) => {
        const title = block.title ?? "Untitled";
        const base = { id: block.id, title, description: title, citation_numbers: [], data };
        if (current) setState({ view: type === "chart" ? { ...base, type, chart_type: "bar", x: group, y: [measure] } : { ...base, type: "table" } });
      },
      (error) => { if (current) setState({ error: messageOf(error) }); },
    );
    return () => { current = false; };
  }, [drawn, dataset, measure, group, period, type, block.id, block.title, attempt]);
  return (
    <div>
      {type === "text" ? <section className={styles.card}><h3 className="mb-2 font-semibold">{block.title}</h3><p className="whitespace-pre-wrap">{block.text}</p></section>
        : !drawn ? <section className={styles.card}><h3 className="font-semibold">{block.title}</h3><p className={styles.muted}>Maps are not available yet.</p></section>
        : state.view ? <AnswerBlocks blocks={[state.view]} citations={[]} />
        : <section className={styles.card}><Pending what="the data" error={state.error} retry={() => { setState({}); setAttempt((value) => value + 1); }} /></section>}
      {onRemove ? <button type="button" onClick={onRemove} className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-primary hover:underline"><Trash2 size={16} aria-hidden="true" />Remove {block.title}</button> : null}
    </div>
  );
}

/** Adds a chart, a table or a text to a report. */
export function AddBlock({ from, onAdd }: { from: Dataset[]; onAdd: (block: ReportBlock) => void }) {
  const [type, setType] = useState<"chart" | "table" | "text">("chart");
  const [dataset, setDataset] = useState<Dataset>();
  const [measure, setMeasure] = useState<keyof typeof measures>("duration_months");
  const [group, setGroup] = useState<keyof typeof groups>("method");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const source = dataset && from.includes(dataset) ? dataset : from[0];
  function add() {
    if (type === "text" && !text.trim()) return setError("Write the text first.");
    setError("");
    const id = `blk_${crypto.randomUUID().slice(0, 8)}`;
    if (type === "text") { onAdd({ id, type, title: "Text", text: text.trim() }); setText(""); return; }
    onAdd({ id, type, title: `${measures[measure]} by ${groups[group].toLowerCase()}`, dataset: source, measure, group_by: group, period: "last_12_months", ...(type === "chart" && { chart_type: "bar" }) });
  }
  const pick = <T extends string>(id: string, label: string, value: T, options: Partial<Record<T, string>>, onChange: (value: T) => void) =>
    <Field id={id} label={label}>{(props) => <select {...props} value={value} onChange={(event) => onChange(event.target.value as T)}>{Object.entries(options).map(([key, name]) => <option key={key} value={key}>{name as string}</option>)}</select>}</Field>;
  return (
    <div className={styles.stack}>
      <div className={styles.chips} role="group" aria-label="What to add">{([["chart", "Chart"], ["table", "Table"], ["text", "Text"]] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={type === id} onClick={() => { setType(id); setError(""); }}>{label}</button>)}</div>
      {type === "text" ? <Field id="block-text" label="Text">{(props) => <textarea {...props} maxLength={5_000} value={text} onChange={(event) => setText(event.target.value)} />}</Field> : <div className={styles.fields}>
        {pick("block-data", "Data", source, Object.fromEntries(from.map((item) => [item, datasets[item]])) as Partial<Record<Dataset, string>>, setDataset)}
        {pick("block-measure", "Show", measure, measures, setMeasure)}
        {pick("block-group", "Grouped by", group, groups, setGroup)}
      </div>}
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
      <div><Button type="button" variant="outline" onClick={add}>Add {type} to report</Button></div>
    </div>
  );
}
