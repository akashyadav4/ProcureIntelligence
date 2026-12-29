"use client";

import { MessagesSquare, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { SourceItem } from "@/app/assistant/chat/sources-panel";
import { planListSchema } from "@/app/workspace/planning/plan-data";
import { usePlanData } from "@/app/workspace/planning/use-plans";
import { messageOf } from "@/lib/api-client";
import { anything, askUrl, at, noteSchema, send, useContract, type Note as NoteItem } from "../shared/contract";
import { Field } from "../shared/guide";
import styles from "../shared/spaces.module.css";
import { Card, Modal, PageHead, Pending } from "../shared/ui";
import { Facts } from "./facts";

const back = { href: "/documents?tab=notes", label: "All notes" };

export function Note({ id }: { id: string }) {
  const { data, error, retry, replace } = useContract(`workspace/notes/${at(id)}`, noteSchema);
  const [editing, setEditing] = useState(false);
  if (!data) return <><PageHead title="Note" back={back} /><Pending what="the note" error={error} retry={retry} /></>;
  return <>
    <PageHead title={data.title} back={back}>{editing ? null : <>
      <Button asChild variant="outline"><Link href={askUrl(`About my note “${data.title}”: `)}><MessagesSquare aria-hidden="true" />Ask about this note</Link></Button>
      <Button type="button" variant="outline" onClick={() => setEditing(true)}><Pencil aria-hidden="true" />Edit</Button>
      <DeleteItem path={`workspace/notes/${at(id)}`} name={data.title} what="note" after={back.href} />
    </>}</PageHead>
    <Facts id={id} plan={data.plan_id} tags={data.tags} date={data.updated_at} />
    <div className={styles.stack}>
      <Card title={editing ? "Edit this note" : "Note"}>{editing ? <EditNote note={data} onDone={(saved) => { if (saved) replace(saved); setEditing(false); }} /> : <>
        <p className="wrap-anywhere whitespace-pre-wrap">{data.body}</p>{data.task_id ? <p className="mt-4"><Link className={styles.link} href="/documents?tab=tasks">Linked task</Link></p> : null}
      </>}</Card>
      {data.citations.length ? <Card title="Sources"><ul className={styles.lines}>{data.citations.map((source) => <li key={source.number}><SourceItem source={source} /></li>)}</ul></Card> : null}
    </div>
  </>;
}

function EditNote({ note, onDone }: { note: NoteItem; onDone: (saved?: NoteItem) => void }) {
  const plans = usePlanData("/plans?limit=100", planListSchema);
  const [plan, setPlan] = useState(note.plan_id ?? "");
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.busy) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title")).trim(), body = String(form.get("body")).trim();
    if (!title || !body) return setState({ error: title ? "Write the note first." : "Enter a title." });
    setState({ busy: true });
    try {
      const { data } = await send("PATCH", `workspace/notes/${at(note.id)}`, noteSchema, { title, body, plan_id: plan || null });
      onDone(data);
    } catch (error) {
      setState({ error: messageOf(error) });
    }
  }
  const known = plans.data?.items ?? [];
  return (
    <form onSubmit={submit} noValidate className={styles.stack}>
      <Field id="note-title" label="Title">{(props) => <input {...props} name="title" maxLength={200} defaultValue={note.title} />}</Field>
      <Field id="note-body" label="Text">{(props) => <textarea {...props} name="body" rows={10} maxLength={100_000} defaultValue={note.body} />}</Field>
      <Field id="note-plan" label="Plan (optional)">{(props) => <select {...props} value={plan} onChange={(event) => setPlan(event.target.value)}>
        <option value="">No plan</option>{plan && !known.some(({ id }) => id === plan) ? <option value={plan}>{plan}</option> : null}{known.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>}</Field>
      {state.error ? <p role="alert" className="font-semibold text-(--wb-error)">{state.error}</p> : null}
      <div className={styles.row}><Button type="submit" aria-disabled={state.busy}>{state.busy ? "Saving…" : "Save"}</Button><Button type="button" variant="outline" onClick={() => onDone()}>Cancel</Button></div>
    </form>
  );
}

export function DeleteItem({ path, name, what, after }: { path: string; name: string; what: string; after: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  async function remove() {
    if (state.busy) return;
    setState({ busy: true });
    try {
      await send("DELETE", path, anything);
      router.replace(after);
    } catch (error) {
      setState({ error: messageOf(error) });
    }
  }
  return (
    <Modal open={open} onOpenChange={setOpen} title={`Delete this ${what}?`} intro={`“${name}” will be deleted. You cannot undo this.`} trigger={<Button type="button" variant="outline"><Trash2 aria-hidden="true" />Delete</Button>}>
      {state.error ? <p role="alert" className="font-semibold text-(--wb-error)!">{state.error}</p> : null}
      <div className={styles.row}><Button type="button" aria-disabled={state.busy} onClick={remove}>{state.busy ? "Deleting…" : `Delete ${what}`}</Button><Button type="button" variant="outline" onClick={() => setOpen(false)}>Keep it</Button></div>
    </Modal>
  );
}
