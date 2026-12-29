"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { AddItem } from "../documents/add-item";
import { artifactsSchema, at, notesSchema, tasksSchema, useContract } from "../shared/contract";
import styles from "../shared/spaces.module.css";
import { Card, DateText, Pending } from "../shared/ui";

/** The notes, saved answers and tasks that belong to one plan. */
export function LinkedItems({ planId }: { planId: string }) {
  const [version, setVersion] = useState(0);
  const added = () => setVersion((value) => value + 1);
  const query = `?plan_id=${at(planId)}&limit=100`;
  const notes = useContract(`workspace/notes${query}`, notesSchema, version);
  const artifacts = useContract(`workspace/artifacts${query}`, artifactsSchema, version);
  const tasks = useContract(`workspace/tasks${query}`, tasksSchema, version);
  const saved = [
    ...(notes.data?.items ?? []).map(({ id, title, plan_id, updated_at }) => ({ id, title, plan_id, kind: "Note", date: updated_at })),
    ...(artifacts.data?.items ?? []).map(({ id, name, plan_id, kind, created_at }) => ({ id, title: name, plan_id, kind: codeLabel(kind), date: created_at })),
  ].filter(({ plan_id }) => plan_id === planId).sort((a, b) => b.date.localeCompare(a.date));
  const open = tasks.data?.items.filter(({ plan_id, status }) => plan_id === planId && status === "open") ?? [];
  const add = (kind: "note" | "task") => <AddItem kind={kind} plan={planId} onAdded={added} trigger={<Button type="button" variant="outline"><Plus aria-hidden="true" />Add a {kind}</Button>} />;
  return (
    <div className={styles.two}>
      <Card title="Notes and saved answers" action={add("note")}>
        {!notes.data ? <Pending what="notes" error={notes.error} retry={notes.retry} />
          : saved.length ? <ul className={styles.lines}>{saved.map(({ id, title, kind, date }) => <li key={id}><Link className={styles.link} href={`/documents/${at(id)}`}>{title}</Link><p className={styles.muted}>{kind}, <DateText value={date} /></p></li>)}</ul>
          : <p className={styles.muted}>Notes and answers you link to this plan appear here.</p>}
      </Card>
      <Card title="Open tasks" action={add("task")}>
        {!tasks.data ? <Pending what="tasks" error={tasks.error} retry={tasks.retry} />
          : open.length ? <ul className={styles.lines}>{open.map(({ id, title, due_date }) => <li key={id}><p>{title}</p><p className={styles.muted}>Due <DateText value={due_date} none="date not set" /></p></li>)}</ul>
          : <p className={styles.muted}>This plan has no open tasks.</p>}
      </Card>
    </div>
  );
}
