"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Plan } from "@/app/workspace/planning/plan-data";
import { messageOf } from "@/lib/api-client";
import { at, checkSchema, finish, read, sectionSchema, sectionsSchema, send, suggestionsSchema, useContract, type Check, type Section } from "../../shared/contract";
import { CheckField, Field, FieldError, Guide, StepForm } from "../../shared/guide";
import styles from "../../shared/spaces.module.css";
import { Pending } from "../../shared/ui";
import { usePhaseSteps, type PhaseProps } from "../plan-phase";
import own from "../plans.module.css";
import { Findings } from "./findings";

type Draft = Pick<Section, "content" | "complete">;
const hints: Record<Section["id"], string> = {
  scope: "What will be delivered, where and by when.",
  qualification: "What a bidder must have done before.",
  evaluation: "How bids are scored.",
  contract_terms: "Payment, delays and changes.",
  budget: "One line for each part of the budget.",
};

export function DraftPhase(props: PhaseProps) {
  const { data, error, retry } = useContract(`workspace/plans/${at(props.plan.id)}/sections`, sectionsSchema);
  return data ? <Sections {...props} loaded={data.items} /> : <Pending what="the draft" error={error} retry={retry} />;
}

/** Phase 3: one step for each section. Text saves by itself when the person leaves the field. */
function Sections({ plan, locked, complete, loaded }: PhaseProps & { loaded: Section[] }) {
  const [saved, setSaved] = useState(loaded);
  const [drafts, setDrafts] = useState<Partial<Record<Section["id"], Draft>>>({});
  const latest = useRef(loaded);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  /** Saves one after the other, because each save needs the version that the one before it returned. */
  function store(id: Section["id"], draft: Draft) {
    const run = queue.current.catch(() => {}).then(async () => {
      const section = latest.current.find((item) => item.id === id)!;
      if (section.content === draft.content && section.complete === draft.complete) return;
      const { data } = await send("PATCH", `workspace/plans/${at(plan.id)}/sections/${id}`, sectionSchema, draft, section.etag);
      latest.current = latest.current.map((item) => (item.id === id ? data : item));
      setSaved(latest.current);
    });
    queue.current = run;
    return run;
  }

  const unsaved = saved.some(({ id, content, complete: done }) => drafts[id] && (drafts[id].content !== content || drafts[id].complete !== done));
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const { steps, current, go, moved, back, forward } = usePhaseSteps("draft", plan, Object.fromEntries(saved.map(({ id, complete: done, content }) =>
    [id, { done, answer: done ? "Complete" : content.trim() ? "Started" : undefined }])));
  const section = saved.find(({ id }) => id === current)!;
  const last = steps.at(-1)?.id === current;
  const missing = saved.filter(({ id, complete: done }) => id !== current && !done);

  return (
    <Guide title="Draft" steps={steps} current={current} onStep={go} summary={<p role="status" className={styles.muted}>{locked ? "Read only" : unsaved ? "Not saved yet" : "All text is saved"}</p>}>
      <SectionStep key={current} plan={plan} section={section} draft={drafts[section.id] ?? section} locked={locked} moved={moved} onBack={back} last={last}
        onChange={(draft) => setDrafts((all) => ({ ...all, [section.id]: draft }))} store={(draft) => store(section.id, draft)}
        onNext={async (draft) => {
          if (!last) return forward();
          if (!locked && !draft.complete) throw new FieldError("section-complete", "Mark this section as complete first.");
          if (!locked && missing.length) { go(missing[0].id); return; }
          await complete();
        }} />
    </Guide>
  );
}

function SectionStep({ plan, section, draft, locked, moved, last, onBack, onChange, store, onNext }: {
  plan: Plan; section: Section; draft: Draft; locked: boolean; moved: boolean; last: boolean; onBack?: () => void;
  onChange: (draft: Draft) => void; store: (draft: Draft) => Promise<void>; onNext: (draft: Draft) => void | Promise<void>;
}) {
  const path = `workspace/plans/${at(plan.id)}/sections/${section.id}`;
  const [check, setCheck] = useState<{ busy?: boolean; findings?: Check["findings"]; text?: string; error?: string }>({});
  const [failed, setFailed] = useState("");
  const wording = useContract(`${path}/suggestions`, suggestionsSchema);
  const [shown, setShown] = useState(0);
  const suggestions = wording.data?.items.filter(({ text }) => text !== draft.content) ?? [];
  const suggestion = suggestions[shown % Math.max(1, suggestions.length)];

  const keep = (next: Draft) => store(next).then(() => setFailed(""), (error) => setFailed(messageOf(error)));

  async function runCheck() {
    if (check.busy) return;
    setCheck({ busy: true });
    try {
      await store(draft);
      const { data } = await send("POST", `${path}/draft-check`, checkSchema);
      const { findings } = await finish(data, () => read(`workspace/plans/${at(plan.id)}/checks/${at(data.id)}`, checkSchema));
      setCheck({ findings, text: draft.content });
    } catch (error) {
      setCheck({ error: messageOf(error) });
    }
  }

  return (
    <StepForm moved={moved} title={section.title} intro={hints[section.id]} next={last ? "Finish Draft" : "Continue"} onBack={onBack} onNext={async () => {
      if (!locked) await store(draft);
      await onNext(draft);
    }}>
      <Field id="section-text" label="Text">
        {(props) => <textarea {...props} className={own.editor} readOnly={locked} maxLength={12_000} value={draft.content} onChange={(event) => onChange({ ...draft, content: event.target.value })} onBlur={() => { if (!locked) void keep(draft); }} />}
      </Field>
      {failed ? <p role="alert" className={styles.error}>{failed} Your text is still here.</p> : null}

      {locked ? null : <>
        {suggestion ? <div className={own.suggestion}>
          <p><strong>Suggested wording</strong> <span className={styles.muted}>Source: {suggestion.source}</span></p>
          <p>{suggestion.text}</p>
          <div className={styles.row}>
            <Button type="button" variant="outline" onClick={() => { const next = { ...draft, content: suggestion.text }; onChange(next); void keep(next); }}>{draft.content.trim() ? "Replace my text" : "Use this wording"}</Button>
            {suggestions.length > 1 ? <Button type="button" variant="outline" onClick={() => setShown((value) => value + 1)}>Show another</Button> : null}
          </div>
        </div> : null}
        <div>
          <Button type="button" variant="outline" aria-disabled={check.busy} onClick={runCheck}>{check.busy ? "Checking…" : "Check against templates"}</Button>
          <div aria-live="polite" className="mt-4">
            {check.error ? <p className={styles.error}>{check.error}</p> : null}
            {check.findings ? <>{check.text !== draft.content ? <p className={`${styles.muted} mb-2`}>The text has changed since this check.</p> : null}<Findings findings={check.findings} /></> : null}
          </div>
        </div>
      </>}
      <CheckField id="section-complete" label="Is this section finished?" text="This section is complete" disabled={locked} checked={draft.complete} onChange={(complete) => { const next = { ...draft, complete }; onChange(next); void keep(next); }} />
    </StepForm>
  );
}
