"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { riskLabels } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { messageOf } from "@/lib/api-client";
import { anything, at, conflictSchema, conflictsSchema, missingSchema, send, useContract, type Conflict } from "../shared/contract";
import { Field } from "../shared/guide";
import styles from "../shared/spaces.module.css";
import { Card, DataTable, Modal, PageHead, Pending } from "../shared/ui";

export function Checks() {
  const [version, setVersion] = useState(0);
  const conflicts = useContract("workbench/conflicts", conflictsSchema, version);
  const missing = useContract("workbench/missing-results", missingSchema, version);
  const reload = () => setVersion((value) => value + 1);
  const open = conflicts.data?.items.filter(({ status }) => status === "open") ?? [];
  const side = ({ label, value, document_id: id }: Conflict["source_a"]) => <><strong className="font-semibold">{value}</strong><small>{id ? <Link href={`/documents/${at(id)}`}>{label}</Link> : label}</small></>;
  return <>
    <PageHead title="Data checks" intro="Settle sources that disagree, and record results that are still missing." />
    <div className={styles.stack}>
      <Card title="Sources that disagree">
        {!conflicts.data ? <Pending what="conflicts" error={conflicts.error} retry={conflicts.retry} /> : open.length ? <DataTable caption="Sources that disagree" rows={open} rowKey={({ id }) => id} columns={[
          { label: "Item", cell: ({ item }) => item }, { label: "Source A", cell: ({ source_a }) => side(source_a) }, { label: "Source B", cell: ({ source_b }) => side(source_b) },
          { label: "Priority", cell: ({ priority }) => <StatusBadge tone={priority}>{riskLabels[priority]}</StatusBadge> }, { label: "Decision", cell: (conflict) => <Resolve conflict={conflict} onDone={reload} /> },
        ]} /> : <p role="status" className={styles.muted}>No sources disagree.</p>}
      </Card>
      <Card title="Results still missing">
        {!missing.data ? <Pending what="missing results" error={missing.error} retry={missing.retry} /> : missing.data.items.length ? <DataTable caption="Results still missing" rows={missing.data.items} rowKey={({ contract_id }) => contract_id} columns={[
          { label: "Contract", cell: ({ name }) => name }, { label: "Predicted", cell: ({ predicted_months }) => `${predicted_months} months` }, { label: "Actual", cell: (item) => <RecordResult id={item.contract_id} name={item.name} onDone={reload} /> },
        ]} /> : <p role="status" className={styles.muted}>Every contract has its result.</p>}
      </Card>
    </div>
  </>;
}

function useSubmit(onDone: () => void) {
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  return { ...state, async run(problem: string | undefined, save: () => Promise<unknown>) {
    if (state.busy) return;
    if (problem) return setState({ error: problem });
    setState({ busy: true });
    try { await save(); onDone(); } catch (cause) { setState({ error: messageOf(cause) }); }
  } };
}
const alert = (text?: string) => (text ? <p role="alert" className="mb-0! font-semibold text-(--wb-error)!">{text}</p> : null);

function Resolve({ conflict, onDone }: { conflict: Conflict; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useSubmit(() => { setOpen(false); onDone(); });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const decision = form.get("decision"), reason = String(form.get("reason")).trim();
    void run(!decision ? "Choose a source." : reason ? undefined : "Give a reason.", () => send("POST", `workbench/conflicts/${at(conflict.id)}/resolution`, conflictSchema, { decision, reason }));
  }
  const choices = [["use_a", `Use ${conflict.source_a.label}: ${conflict.source_a.value}`], ["use_b", `Use ${conflict.source_b.label}: ${conflict.source_b.value}`], ["keep_both", "Keep both and mark the conflict"]];
  return (
    <Modal open={open} onOpenChange={setOpen} title="Which source is right?" intro={conflict.item} trigger={<Button type="button" variant="outline" aria-label={`Resolve: ${conflict.item}`}>Resolve</Button>}>
      <form onSubmit={submit} noValidate>
        <fieldset><legend className="sr-only">Decision</legend>{choices.map(([value, label]) => <label key={value} className={styles.check}><input type="radio" name="decision" value={value} />{label}</label>)}</fieldset>
        <Field id="conflict-reason" label="Reason">{(props) => <textarea {...props} name="reason" maxLength={1_000} />}</Field>
        {alert(error)}<Button type="submit" aria-disabled={busy}>{busy ? "Saving…" : "Save decision"}</Button>
      </form>
    </Modal>
  );
}

function RecordResult({ id, name, onDone }: { id: string; name: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useSubmit(() => { setOpen(false); onDone(); });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const months = Number(new FormData(event.currentTarget).get("months"));
    void run(months > 0 ? undefined : "Enter the number of months.", () => send("PUT", `workbench/missing-results/${at(id)}`, anything, { actual_duration_months: months }));
  }
  return (
    <Modal open={open} onOpenChange={setOpen} title="Record the actual result" intro={name} trigger={<Button type="button" variant="outline" aria-label={`Record result: ${name}`}>Record result</Button>}>
      <form onSubmit={submit} noValidate>
        <Field id="actual-months" label="Actual duration in months">{(props) => <input {...props} name="months" type="number" min="1" step="any" inputMode="decimal" />}</Field>
        {alert(error)}<Button type="submit" aria-disabled={busy}>{busy ? "Saving…" : "Save result"}</Button>
      </form>
    </Modal>
  );
}
