"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { codeLabel, roles } from "@/app/workspace/planning/plan-data";
import { messageOf, useApi } from "@/lib/api-client";
import { catalogSchema, catalogUrl, destinationSchema, pageFor, send } from "@/app/(spaces)/shared/contract";
import { Choices, Field } from "@/app/(spaces)/shared/guide";
import { plansUrl } from "@/app/(spaces)/plans/phases";
import styles from "@/app/(spaces)/shared/spaces.module.css";
import { Modal } from "@/app/(spaces)/shared/ui";
import own from "./search.module.css";

// “Find information” opened the search page, which is hidden for now.
const goals = [
  { value: "analyse_plans", label: "See how procurement plans went" },
  { value: "create_report", label: "Create a report" },
];

/** Three questions that lead to the right page. */
export function GuidedApproach() {
  const [open, setOpen] = useState(false);
  return (
    <section className={own.guided} aria-labelledby="guided-approach">
      <div><h2 id="guided-approach">Not sure where to start?</h2><p className={styles.muted}>Answer three questions and go straight to the right page.</p></div>
      <Modal open={open} onOpenChange={setOpen} title="Guided approach" intro="PRISM opens the page that fits your answers." trigger={<Button type="button" variant="outline">Start guided approach</Button>}><Questions /></Modal>
    </section>
  );
}

function Questions() {
  const router = useRouter();
  const { data } = useApi(catalogUrl, catalogSchema);
  const [goal, setGoal] = useState("analyse_plans");
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.busy) return;
    const form = new FormData(event.currentTarget);
    const project = String(form.get("project")), role = String(form.get("role"));
    // The plan analysis has one page, so the backend need not choose it.
    if (goal === "analyse_plans") return router.push(plansUrl(project));
    setState({ busy: true });
    try {
      const { data: found } = await send("POST", "guided-approach", destinationSchema, { goal, ...(project && { project }), ...(role && { user_role: role }) });
      router.push(pageFor(found.route));
    } catch (error) {
      setState({ error: messageOf(error) });
    }
  }
  return (
    <form onSubmit={submit}>
      <Choices id="guided-goal" legend="What do you need to do?" options={goals} value={[goal]} onChange={([value]) => setGoal(value)} />
      <Field id="guided-project" label="Which project? (optional)">{(props) => <select {...props} name="project" defaultValue=""><option value="">No project yet</option>{data?.projects.map(({ projectId, name }) => <option key={projectId} value={projectId}>{name}</option>)}</select>}</Field>
      <Field id="guided-role" label="What is your role? (optional)">{(props) => <select {...props} name="role" defaultValue=""><option value="">Another role</option>{roles.map((role) => <option key={role} value={role}>{codeLabel(role)}</option>)}</select>}</Field>
      {state.error ? <p role="alert" className="mb-0! font-semibold text-(--wb-error)!">{state.error}</p> : null}
      <Button type="submit" aria-disabled={state.busy}>{state.busy ? "Opening…" : "Take me there"}</Button>
    </form>
  );
}
