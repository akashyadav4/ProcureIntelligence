"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { messageOf } from "@/lib/api-client";
import { artifactsSchema, at, documentsSchema, notesSchema, send, taskSchema, tasksSchema, useContract, type Task } from "../shared/contract";
import styles from "../shared/spaces.module.css";
import { Card, DataTable, DateText, PageHead, PageTabs, Pending, Tag } from "../shared/ui";
import { planUrl } from "../plans/phases";
import { AddItem } from "./add-item";

const tabs = [["notes", "Notes"], ["tasks", "Tasks"], ["artifacts", "Artifacts"], ["documents", "Source documents"]] as const;

export function Documents() {
  const requested = useSearchParams().get("tab");
  const tab = tabs.find(([id]) => id === requested)?.[0] ?? "notes";
  return <>
    <PageHead title="Documents" intro="Your notes and tasks, the outputs you saved, and the documents your plans use." />
    <PageTabs label="Documents" current={tab} tabs={tabs.map(([id, label]) => ({ id, label, href: `/documents?tab=${id}` }))} />
    {tab === "notes" ? <Notes /> : tab === "tasks" ? <Tasks /> : tab === "artifacts" ? <Artifacts /> : <Sources />}
  </>;
}

const planLink = (id: string | null | undefined) => (id ? <Link href={planUrl(id)}>{id}</Link> : <span className={styles.muted}>None</span>);
const itemLink = (id: string, name: string) => <><Link href={`/documents/${at(id)}`}>{name}</Link><small className="mono">{id}</small></>;
const tags = (items: string[]) => (items.length ? <span className={styles.row}>{items.map((item) => <Tag key={item}>{item}</Tag>)}</span> : <span className={styles.muted}>None</span>);
/** The words to look for in one list, and the path that asks for them. */
function useWords(path: string) {
  const [words, setWords] = useState("");
  const q = useDeferredValue(words.trim());
  return { words, setWords, path: q ? `${path}?${new URLSearchParams({ q })}` : path };
}
const SearchIn = ({ what, words, setWords }: { what: string; words: string; setWords: (words: string) => void }) => (
  <input type="search" className="mb-4 sm:w-72!" aria-label={`Search ${what}`} placeholder={`Search ${what}`} value={words} onChange={(event) => setWords(event.target.value)} />
);
const empty = (text: string) => <p role="status" className={styles.muted}>{text}</p>;

function Notes() {
  const [version, setVersion] = useState(0);
  const { path, ...search } = useWords("workspace/notes");
  const { data, error, retry } = useContract(path, notesSchema, version);
  return (
    <Card title="Notes" action={<AddItem kind="note" onAdded={() => setVersion((value) => value + 1)} />}>
      <SearchIn what="notes" {...search} />
      {!data ? <Pending what="notes" error={error} retry={retry} /> : data.items.length ? <DataTable caption="Notes" rows={data.items} rowKey={({ id }) => id} columns={[
        { label: "Note", cell: ({ id, title }) => itemLink(id, title) }, { label: "Plan", cell: ({ plan_id }) => planLink(plan_id) }, { label: "Task", cell: ({ task_id }) => (task_id ? <Link href="/documents?tab=tasks">{task_id}</Link> : <span className={styles.muted}>None</span>) },
        { label: "Tags", cell: (note) => tags(note.tags) }, { label: "Updated", cell: ({ updated_at }) => <DateText value={updated_at} /> },
      ]} /> : empty(search.words ? "No notes match." : "No notes yet.")}
    </Card>
  );
}

function Tasks() {
  const [version, setVersion] = useState(0);
  const [show, setShow] = useState<"open" | "done" | "all">("open");
  const [problem, setProblem] = useState("");
  const { data, error, retry, replace } = useContract("workspace/tasks", tasksSchema, version);
  async function setDone(task: Task, done: boolean) {
    setProblem("");
    try {
      const { data: saved } = await send("PATCH", `workspace/tasks/${at(task.id)}`, taskSchema, { status: done ? "done" : "open" });
      if (data) replace({ items: data.items.map((item) => (item.id === saved.id ? saved : item)) });
    } catch (cause) {
      setProblem(messageOf(cause));
    }
  }
  const items = data?.items.filter(({ status }) => show === "all" || status === show) ?? [];
  return (
    <Card title="Tasks" action={<AddItem kind="task" onAdded={() => setVersion((value) => value + 1)} />}>
      <div className={`${styles.chips} mb-4`} role="group" aria-label="Which tasks">{(["open", "done", "all"] as const).map((id) => <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)}>{codeLabel(id)}</button>)}</div>
      {problem ? <p role="alert" className={styles.error}>{problem}</p> : null}
      {!data ? <Pending what="tasks" error={error} retry={retry} /> : items.length ? <DataTable caption="Tasks" rows={items} rowKey={({ id }) => id} columns={[
        { label: "Task", cell: (task) => <label className={styles.check}><input type="checkbox" checked={task.status === "done"} onChange={(event) => setDone(task, event.target.checked)} /><span><span className="sr-only">Done: </span>{task.title}</span></label> },
        { label: "Plan", cell: ({ plan_id }) => planLink(plan_id) }, { label: "Note", cell: ({ note_id }) => (note_id ? <Link href={`/documents/${at(note_id)}`}>{note_id}</Link> : <span className={styles.muted}>None</span>) },
        { label: "Assigned to", cell: ({ assignee }) => assignee?.name ?? <span className={styles.muted}>Nobody</span> }, { label: "Due", cell: ({ due_date }) => <DateText value={due_date} /> },
      ]} /> : empty(show === "open" ? "No open tasks." : "No tasks here.")}
    </Card>
  );
}

function Artifacts() {
  const { path, ...search } = useWords("workspace/artifacts");
  const { data, error, retry } = useContract(path, artifactsSchema);
  return (
    <Card title="Artifacts">
      <SearchIn what="artifacts" {...search} />
      {!data ? <Pending what="artifacts" error={error} retry={retry} /> : data.items.length ? <DataTable caption="Artifacts" rows={data.items} rowKey={({ id }) => id} columns={[
        { label: "Artifact", cell: ({ id, name }) => itemLink(id, name) }, { label: "Kind", cell: ({ kind }) => codeLabel(kind) }, { label: "Plan", cell: ({ plan_id }) => planLink(plan_id) },
        { label: "Tags", cell: (item) => tags(item.tags) }, { label: "Saved", cell: ({ created_at }) => <DateText value={created_at} /> },
      ]} /> : empty(search.words ? "No artifacts match." : "No artifacts yet. Charts, tables and maps you save appear here.")}
    </Card>
  );
}

function Sources() {
  const { path, ...search } = useWords("documents");
  const { data, error, retry } = useContract(path, documentsSchema);
  return (
    <Card title="Source documents" action={<Link className={styles.link} href="/extensions">Add your own data</Link>}>
      <SearchIn what="source documents" {...search} />
      {!data ? <Pending what="documents" error={error} retry={retry} /> : data.items.length ? <DataTable caption="Source documents" rows={data.items} rowKey={({ id }) => id} columns={[
        { label: "Name", cell: ({ id, name }) => itemLink(id, name) }, { label: "Type", cell: ({ format }) => codeLabel(format) }, { label: "Plan", cell: ({ plan_id }) => planLink(plan_id) },
        { label: "Tags", cell: (item) => tags(item.tags) }, { label: "Updated", cell: ({ updated_at }) => <DateText value={updated_at} /> },
      ]} /> : empty(search.words ? "No documents match." : "No documents yet.")}
    </Card>
  );
}
