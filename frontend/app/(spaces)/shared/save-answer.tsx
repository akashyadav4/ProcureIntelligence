"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { AnswerBlock, Citation } from "@/app/assistant/chat/chat-types";
import { plainOf } from "@/app/assistant/chat/reply-text";
import { planListSchema } from "@/app/workspace/planning/plan-data";
import { usePlanData } from "@/app/workspace/planning/use-plans";
import { messageOf } from "@/lib/api-client";
import { planUrl } from "../plans/phases";
import { artifactSchema, at, noteSchema, planSourcesSchema, send } from "./contract";
import { Choices, Field, FieldError } from "./guide";
import styles from "./spaces.module.css";
import { Modal } from "./ui";

/** `id` is set when the answer is kept by the PRISM API: the API then copies the answer with its sources and visuals. */
type SavedAnswer = { id?: string; question: string; text: string; citations: Citation[]; blocks: AnswerBlock[] };
type Kind = "note" | "artifact" | "evidence";

/** Keeps an answer: as a note, as an artifact, or as evidence in a plan. */
export function SaveAnswer({ answer, trigger }: { answer: SavedAnswer; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Modal open={open} onOpenChange={setOpen} title="Save this answer" intro="Find it again under Documents, or in the plan you link it to." trigger={trigger}>
      <SaveForm answer={answer} onClose={() => setOpen(false)} />
    </Modal>
  );
}

/** The answer as plain text, with its sources under it. */
export function answerAsText({ text, citations }: Pick<SavedAnswer, "text" | "citations">) {
  const sources = citations.map(({ number, title, locator }) => `[${number}] ${[title, locator].filter(Boolean).join(", ")}`);
  return [plainOf(text).trim(), sources.length ? `Sources:\n${sources.join("\n")}` : ""].filter(Boolean).join("\n\n");
}

function SaveForm({ answer, onClose }: { answer: SavedAnswer; onClose: () => void }) {
  const plans = usePlanData("/plans?limit=100", planListSchema);
  const [kind, setKind] = useState<Kind>("note");
  const [state, setState] = useState<{ busy?: boolean; error?: string; saved?: { href: string; label: string } }>({});
  const visuals = answer.id ? answer.blocks.filter(({ type }) => type !== "graph") : [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim(), plan = String(form.get("plan")), block = String(form.get("block") ?? "");
    setState({ busy: true });
    try {
      if (kind !== "evidence" && !name) throw new FieldError("save-name", "Enter a name.");
      if (kind === "evidence" && !plan) throw new FieldError("save-plan", "Choose a plan.");
      const link = plan ? { plan_id: plan } : {};
      if (kind === "note") {
        const { data } = await send("POST", "workspace/notes", noteSchema, { title: name, body: answerAsText(answer), ...link, ...(answer.id && { answer_id: answer.id }) });
        setState({ saved: { href: `/documents/${at(data.id)}`, label: "Open the note" } });
      } else if (kind === "artifact") {
        const visual = visuals.find(({ id }) => id === block);
        const { data } = await send("POST", "workspace/artifacts", artifactSchema, {
          name, kind: visual?.type ?? "text", ...link, ...(visual ? { answer_id: answer.id, block_id: visual.id } : { text: answerAsText(answer), ...(answer.id && { answer_id: answer.id }) }),
        });
        setState({ saved: { href: `/documents/${at(data.id)}`, label: "Open the artifact" } });
      } else {
        await send("POST", `workspace/plans/${at(plan)}/sources`, planSourcesSchema, { section: String(form.get("section")), items: [{ kind: "answer", answer_id: answer.id }] });
        setState({ saved: { href: planUrl(plan), label: "Open the plan" } });
      }
    } catch (error) {
      setState({ error: messageOf(error) });
      if (error instanceof FieldError) document.getElementById(error.field)?.focus();
    }
  }

  if (state.saved) return <div className={styles.stack}>
    <p role="status" className={styles.saved}>Saved.</p>
    <div className={styles.row}><Button asChild><Link href={state.saved.href}>{state.saved.label}</Link></Button><Button type="button" variant="outline" onClick={onClose}>Close</Button></div>
  </div>;
  return (
    <form onSubmit={submit} noValidate>
      <Choices id="save-kind" legend="Save it as" value={[kind]} onChange={([value]) => { setKind(value as Kind); setState({}); }} options={[
        { value: "note", label: "A note", detail: "Text you can edit" },
        { value: "artifact", label: "An artifact", detail: visuals.length ? "The text, a chart, a table or a map" : "A fixed copy of the text" },
        ...(answer.id ? [{ value: "evidence", label: "Evidence in a plan", detail: "For its lessons or its market section" }] : []),
      ]} />
      {kind === "artifact" && visuals.length ? <Field id="save-block" label="What to save">{(props) => <select {...props} name="block"><option value="">Answer text</option>{visuals.map(({ id, type, title }) => <option key={id} value={id}>{type.charAt(0).toUpperCase() + type.slice(1)}: {title}</option>)}</select>}</Field> : null}
      {kind === "evidence" ? <Field id="save-section" label="Section">{(props) => <select {...props} name="section"><option value="lessons">Lessons</option><option value="market">Market</option></select>}</Field>
        : <Field id="save-name" label="Name">{(props) => <input {...props} name="name" maxLength={150} defaultValue={answer.question.slice(0, 150)} />}</Field>}
      <Field id="save-plan" label={kind === "evidence" ? "Plan" : "Plan (optional)"}>{(props) => <select {...props} name="plan" defaultValue=""><option value="">{kind === "evidence" ? "Choose a plan" : "No plan"}</option>{plans.data?.items.filter(({ status }) => kind !== "evidence" || status === "in_progress").map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select>}</Field>
      {state.error ? <p role="alert" className="mb-0! font-semibold text-(--wb-error)!">{state.error}</p> : null}
      <Button type="submit" aria-disabled={state.busy}>{state.busy ? "Saving…" : "Save"}</Button>
    </form>
  );
}
