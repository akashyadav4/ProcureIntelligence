"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { messageOf } from "@/lib/api-client";
import { at, extensionSchema, extensionsSchema, matchesSchema, matchSchema, send, useContract, validationSchema, type Extension } from "../shared/contract";
import { Field } from "../shared/guide";
import styles from "../shared/spaces.module.css";
import { Card, DataTable, Modal, PageHead, PageTabs, Pending, Tag } from "../shared/ui";

const statuses: Record<Extension["status"], string> = { checking: "Being checked", needs_review: "Needs your review", waiting_approval: "Waiting for approval", approved: "Approved", rejected: "Rejected" };
type Kind = Extension["type"];
const nameOf = (kind: Kind) => (kind === "data" ? "data" : "a model");

export function Extensions() {
  const kind: Kind = useSearchParams().get("type") === "model" ? "model" : "data";
  const [version, setVersion] = useState(0);
  const { data, error, retry } = useContract(`workspace/extensions?type=${kind}`, extensionsSchema, version);
  const own = data?.items.filter(({ in_catalog }) => !in_catalog) ?? [];
  const catalogue = data?.items.filter(({ in_catalog }) => in_catalog) ?? [];
  return <>
    <PageHead title="Extensions" intro="Bring your own data and models. Each one is checked before a plan can use it."><AddExtension key={kind} kind={kind} onAdded={() => setVersion((value) => value + 1)} /></PageHead>
    <PageTabs label="Kind of extension" current={kind} tabs={[{ id: "data", label: "Data", href: "/extensions?type=data" }, { id: "model", label: "Models", href: "/extensions?type=model" }]} />
    {!data ? <Pending what="extensions" error={error} retry={retry} /> : <div className={styles.stack}>
      {own.length ? own.map((item) => <OwnExtension key={item.id} item={item} />) : <p className={styles.muted}>You have not added {nameOf(kind)} yet.</p>}
      <Card title="Approved catalogue">{catalogue.length ? <DataTable caption="Approved catalogue" rows={catalogue} rowKey={({ id }) => id} columns={[
        { label: "Name", cell: ({ name }) => name }, { label: "Used for", cell: ({ purpose }) => purpose ?? <span className={styles.muted}>Not given</span> }, { label: "Status", cell: ({ in_use }) => <Tag>{in_use ? "In use" : "Approved"}</Tag> },
      ]} /> : <p className={styles.muted}>Nothing is approved yet.</p>}</Card>
    </div>}
  </>;
}

function OwnExtension({ item }: { item: Extension }) {
  const [version, setVersion] = useState(0);
  const { data: checks, error, retry } = useContract(`workspace/extensions/${at(item.id)}/validation`, validationSchema, version);
  const facts = checks && ([
    ["Quality", checks.quality], ["Complete rows", checks.complete_rows_percent != null ? `${checks.complete_rows_percent}%` : null], ["Names to review", item.type === "data" && checks.status === "done" ? String(checks.matches_to_review ?? 0) : null],
    ["Accuracy", checks.accuracy], ["Fair across regions", checks.regional_fairness], ["Safety", checks.safety],
  ] as const).filter(([, value]) => value != null);
  return (
    <Card title={item.name} action={<Tag>{statuses[item.status]}</Tag>}>
      {!checks || !facts ? <Pending what="the checks" error={error} retry={retry} />
        : checks.status === "running" ? <p className={styles.muted}>The checks are still running.</p>
        : checks.status === "failed" ? <p className={styles.error}>The checks could not be finished.</p>
        : <dl className={styles.fields}>{facts.map(([label, value]) => <div key={label}><dt className={styles.muted}>{label}</dt><dd>{codeLabel(value ?? "")}</dd></div>)}</dl>}
      {checks?.status === "done" && item.type === "data" ? <Matches extension={item.id} onDecided={() => setVersion((value) => value + 1)} /> : null}
      {item.document_id ? <p className="mt-4"><Link className={styles.link} href={`/documents/${at(item.document_id)}`}>See in documents</Link></p> : null}
    </Card>
  );
}

/** Names in the data that may be the same as names PRISM already knows. */
function Matches({ extension, onDecided }: { extension: string; onDecided: () => void }) {
  const path = `workspace/extensions/${at(extension)}/matches`;
  const { data, error, retry, replace } = useContract(path, matchesSchema);
  const [problem, setProblem] = useState("");
  async function decide(id: string, decision: "same" | "different") {
    setProblem("");
    try {
      const { data: saved } = await send("PUT", `${path}/${at(id)}/decision`, matchSchema, { decision });
      if (data) replace({ items: data.items.map((item) => (item.id === saved.id ? saved : item)) });
      onDecided();
    } catch (cause) {
      setProblem(messageOf(cause));
    }
  }
  if (!data) return <Pending what="names" error={error} retry={retry} />;
  if (!data.items.length) return null;
  return <div className="mt-6">
    <h3 className="mb-3 font-semibold">Are these the same?</h3>
    {problem ? <p role="alert" className={styles.error}>{problem}</p> : null}
    <ul className={styles.lines}>{data.items.map(({ id, source_value, candidate_name, decision }) => <li key={id} className={styles.rowApart}>
      <span>{source_value} <span className={styles.muted}>and</span> {candidate_name}</span>
      <span className={styles.chips} role="group" aria-label={`${source_value} and ${candidate_name}`}>{(["same", "different"] as const).map((value) => <button key={value} type="button" aria-pressed={decision === value} onClick={() => decide(id, value)}>{codeLabel(value)}</button>)}</span>
    </li>)}</ul>
  </div>;
}

function AddExtension({ kind, onAdded }: { kind: Kind; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim(), purpose = String(form.get("purpose")).trim();
    if (!name) return setState({ error: "Enter a name." });
    setState({ busy: true });
    try {
      await send("POST", "workspace/extensions", extensionSchema, { type: kind, name, visibility: form.get("visibility"), ...(purpose && { purpose }) });
      setState({});
      setOpen(false);
      onAdded();
    } catch (cause) {
      setState({ error: messageOf(cause) });
    }
  }
  return (
    <Modal open={open} onOpenChange={setOpen} title={`Add ${nameOf(kind)}`} intro={kind === "data" ? "Uploading a file is not connected yet, so this adds the name only." : "Connecting a model is not ready yet, so this adds the name only."} trigger={<Button type="button"><Plus aria-hidden="true" />Add {nameOf(kind)}</Button>}>
      <form onSubmit={submit} noValidate>
        <Field id="extension-name" label="Name">{(props) => <input {...props} name="name" maxLength={150} />}</Field>
        <Field id="extension-purpose" label="Used for (optional)">{(props) => <input {...props} name="purpose" maxLength={150} />}</Field>
        <Field id="extension-visibility" label="Who can use it">{(props) => <select {...props} name="visibility"><option value="only_me">Only me</option><option value="my_team">My team</option></select>}</Field>
        {state.error ? <p role="alert" className="mb-0! font-semibold text-(--wb-error)!">{state.error}</p> : null}
        <Button type="submit" aria-disabled={state.busy}>{state.busy ? "Saving…" : `Add ${nameOf(kind)}`}</Button>
      </form>
    </Modal>
  );
}
