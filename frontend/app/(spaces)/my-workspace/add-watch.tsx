"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { messageOf, useApi } from "@/lib/api-client";
import { anything, catalogSchema, catalogUrl, send } from "../shared/contract";
import { Field } from "../shared/guide";
import { Modal } from "../shared/ui";

export function AddWatch({ trigger, onAdded }: { trigger: ReactNode; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Modal open={open} onOpenChange={setOpen} title="Watch a record" intro="Its changes show on your Overview." trigger={trigger}>
      <WatchForm onAdded={() => { setOpen(false); onAdded(); }} />
    </Modal>
  );
}

function WatchForm({ onAdded }: { onAdded: () => void }) {
  const catalog = useApi(catalogUrl, catalogSchema);
  const [type, setType] = useState("project");
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.busy) return;
    const target = String(new FormData(event.currentTarget).get("target")).trim();
    if (!target) return setState({ error: type === "project" ? "Choose a project." : `Enter the ${type} ID.` });
    setState({ busy: true });
    try {
      await send("POST", "workspace/watch-list", anything, { target_type: type, target_id: target, notify: true });
      onAdded();
    } catch (error) {
      setState({ error: messageOf(error) });
    }
  }
  return (
    <form onSubmit={submit} noValidate>
      <Field id="watch-type" label="What to watch">{(props) => <select {...props} value={type} onChange={(event) => { setType(event.target.value); setState({}); }}><option value="project">A project</option><option value="contract">A contract</option><option value="supplier">A supplier</option></select>}</Field>
      {type === "project" ? <Field key="project" id="watch-target" label="Project">{(props) => <select {...props} name="target" defaultValue=""><option value="">{catalog.error ? "The projects could not be loaded" : "Choose a project"}</option>{catalog.data?.projects.map(({ projectId, name }) => <option key={projectId} value={projectId}>{name} ({projectId})</option>)}</select>}</Field>
        : <Field key={type} id="watch-target" label={type === "contract" ? "Contract ID" : "Supplier ID"}>{(props) => <input {...props} name="target" maxLength={128} />}</Field>}
      {state.error ? <p role="alert" className="mb-0! font-semibold text-(--wb-error)!">{state.error}</p> : null}
      <Button type="submit" aria-disabled={state.busy}>{state.busy ? "Saving…" : "Watch"}</Button>
    </form>
  );
}
