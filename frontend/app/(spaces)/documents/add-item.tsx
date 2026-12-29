"use client";

import { Plus } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { planListSchema } from "@/app/workspace/planning/plan-data";
import { usePlanData } from "@/app/workspace/planning/use-plans";
import { messageOf } from "@/lib/api-client";
import { noteSchema, send, taskSchema } from "../shared/contract";
import { Field } from "../shared/guide";
import styles from "../shared/spaces.module.css";
import { Modal } from "../shared/ui";

/** Adds a note or a task. `trigger` replaces the usual button, and `plan` is the plan it is linked to. */
export function AddItem({ kind, onAdded, trigger, plan }: { kind: "note" | "task"; onAdded: () => void; trigger?: ReactNode; plan?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Modal open={open} onOpenChange={setOpen} title={`Add a ${kind}`} intro={kind === "note" ? "Link it to a plan so you can find it there." : "The task is assigned to you."} trigger={trigger ?? <Button type="button"><Plus aria-hidden="true" />Add {kind}</Button>}>
      <AddForm kind={kind} plan={plan} onAdded={() => { setOpen(false); onAdded(); }} />
    </Modal>
  );
}

function AddForm({ kind, plan: linked, onAdded }: { kind: "note" | "task"; plan?: string; onAdded: () => void }) {
  const plans = usePlanData("/plans?limit=100", planListSchema);
  const [makeTask, setMakeTask] = useState(false);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.busy) return;
    const form = new FormData(event.currentTarget);
    const text = String(form.get("text")).trim(), plan = String(form.get("plan")), due = String(form.get("due") ?? "");
    if (!text) return setState({ error: kind === "note" ? "Write the note first." : "Enter the task first." });
    setState({ busy: true });
    try {
      const shared = plan ? { plan_id: plan } : {};
      if (kind === "note") await send("POST", "workspace/notes", noteSchema, { body: text, ...shared, ...(makeTask && { make_task: due ? { due_date: due } : {} }) });
      else await send("POST", "workspace/tasks", taskSchema, { title: text, ...shared, ...(due && { due_date: due }) });
      onAdded();
    } catch (error) {
      setState({ error: messageOf(error) });
    }
  }
  return (
    <form onSubmit={submit} noValidate>
      <Field id="item-text" label={kind === "note" ? "Note" : "Task"}>{(props) => (kind === "note" ? <textarea {...props} name="text" maxLength={5_000} /> : <input {...props} name="text" maxLength={200} />)}</Field>
      <Field id="item-plan" label="Plan (optional)">{(props) => <select key={plans.data ? "loaded" : "loading"} {...props} name="plan" defaultValue={linked ?? ""}><option value="">No plan</option>{plans.data?.items.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select>}</Field>
      {kind === "note" ? <label className={styles.check}><input type="checkbox" checked={makeTask} onChange={(event) => setMakeTask(event.target.checked)} />Also create a task</label> : null}
      {kind === "task" || makeTask ? <Field id="item-due" label="Due date (optional)">{(props) => <input {...props} name="due" type="date" />}</Field> : null}
      {state.error ? <p role="alert" className="mb-0! font-semibold text-(--wb-error)!">{state.error}</p> : null}
      <Button type="submit" aria-disabled={state.busy}>{state.busy ? "Saving…" : `Save ${kind}`}</Button>
    </form>
  );
}
