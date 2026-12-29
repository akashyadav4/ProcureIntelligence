"use client";

import { ArrowLeft, ArrowRight, Check, LoaderCircle } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { messageOf } from "@/lib/api-client";
import styles from "./spaces.module.css";

/* The guided form, after Report FE's guided report: where you are, one step at a time, and what you have answered so far. */

export type GuideStep = {
  id: string;
  name: string;
  done: boolean;
  /** The step's answer in a few words, for the summary. */
  answer?: string;
  /** Left out of the count of steps that are done. */
  optional?: boolean;
  /** It cannot be opened yet. */
  closed?: boolean;
};

export function Guide({ title, steps, current, onStep, summary, children }: {
  title: string; steps: GuideStep[]; current: string; onStep: (id: string) => void; summary?: ReactNode; children: ReactNode;
}) {
  const index = Math.max(0, steps.findIndex(({ id }) => id === current));
  const counted = steps.filter(({ optional }) => !optional);
  const done = counted.filter((step) => step.done).length;
  const missing = counted.filter((step) => !step.done);
  const answers = steps.filter(({ answer }) => answer);
  return (
    <div className={styles.guide}>
      <div className={styles.guideMain}>
        <nav aria-label={`${title}: steps`} className={`${styles.panel} ${styles.progress}`}>
          <p aria-hidden="true"><strong>{steps[index].name}</strong><span>Step {index + 1} of {steps.length}</span></p>
          <span aria-hidden="true" className={styles.meter}><i style={{ width: `${((index + 1) / steps.length) * 100}%` }} /></span>
          <ol>
            {steps.map((step, at) => {
              const here = at === index;
              const state = here ? "current" : step.done ? "done" : "todo";
              const content = <>
                {state === "done" ? <Check size={14} aria-hidden="true" /> : <span aria-hidden="true">{at + 1}</span>}
                <span className="sr-only">Step {at + 1}{here ? ", you are here" : step.done ? ", done" : ""}: </span>{step.name}
              </>;
              return <li key={step.id}>{here || step.closed
                ? <span data-state={state} aria-current={here ? "step" : undefined}>{content}</span>
                : <button type="button" data-state={state} onClick={() => onStep(step.id)}>{content}</button>}</li>;
            })}
          </ol>
        </nav>
        {children}
      </div>
      <aside aria-label={`${title}: summary`} className={`${styles.panel} ${styles.summary}`}>
        <div className={styles.summaryHead}>
          <Ring percent={counted.length ? Math.round((done / counted.length) * 100) : 0} />
          <div><h2>{title}</h2><p className={styles.muted}>{done} of {counted.length} steps done</p></div>
        </div>
        {missing.length ? <div className={styles.missing}><p>Still needed</p><ul>{missing.map(({ id, name }) => <li key={id}>{name}</li>)}</ul></div> : null}
        {answers.length ? <dl>{answers.map(({ id, name, answer }) => <div key={id}><dt>{name}</dt><dd>{answer}</dd></div>)}</dl> : null}
        {summary}
      </aside>
    </div>
  );
}

const ROUND = 2 * Math.PI * 26;
function Ring({ percent }: { percent: number }) {
  return (
    <span className={styles.ring}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="26" />
        {percent ? <circle cx="32" cy="32" r="26" data-part="done" strokeDasharray={`${(percent / 100) * ROUND} ${ROUND}`} /> : null}
      </svg>
      <span>{percent}%</span>
    </span>
  );
}

/** A problem with one answer. The step stays open, and the field takes the focus. */
export class FieldError extends Error {
  constructor(readonly field: string, message: string) {
    super(message);
  }
}

const ProblemContext = createContext<{ field?: string; message?: string }>({});
export function useProblem(field: string) {
  const problem = useContext(ProblemContext);
  return problem.field === field ? problem.message : undefined;
}

/** One step: a question, its fields, and Back and Continue. Continue waits for `onNext`, which saves the step. */
export function StepForm({ title, intro, onBack, next = "Continue", onNext, moved, children }: {
  title: string; intro?: string; onBack?: () => void; next?: string; onNext: () => void | Promise<unknown>;
  /** The person came here from another step, so the heading takes the focus. */
  moved?: boolean; children: ReactNode;
}) {
  const [state, setState] = useState<{ pending?: boolean; message?: string; field?: string }>({});
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!moved) return;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [moved]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (state.pending) return;
    setState({ pending: true });
    try {
      await onNext();
      setState({});
    } catch (error) {
      const field = error instanceof FieldError ? error.field : undefined;
      setState({ message: messageOf(error), field });
      if (field) document.getElementById(field)?.focus();
    }
  }

  return (
    <form noValidate onSubmit={submit} className={`${styles.panel} ${styles.stepForm}`}>
      <div className={styles.stepHead}>
        <h2 ref={heading} tabIndex={-1}>{title}</h2>
        {intro ? <p className={styles.intro}>{intro}</p> : null}
      </div>
      <ProblemContext value={state}>{children}</ProblemContext>
      {state.message && !state.field ? <p role="alert" className={styles.error}>{state.message}</p> : null}
      <div className={styles.stepFoot}>
        {onBack ? <Button type="button" variant="outline" onClick={onBack}><ArrowLeft aria-hidden="true" />Back</Button> : <span />}
        <Button type="submit" aria-disabled={state.pending || undefined}>
          {state.pending ? <><LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />Saving…</> : <>{next}<ArrowRight aria-hidden="true" /></>}
        </Button>
      </div>
    </form>
  );
}

/** A labelled text, date or choice field, with its hint and its problem tied to it. */
export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  const problem = useProblem(id);
  const describedBy = [hint && `${id}-hint`, problem && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {hint ? <p id={`${id}-hint`} className={styles.muted}>{hint}</p> : null}
      {children({ id, ...(problem && { "aria-invalid": true as const }), ...(describedBy && { "aria-describedby": describedBy }) })}
      {problem ? <p id={`${id}-error`} role="alert" className={styles.error}>{problem}</p> : null}
    </div>
  );
}

type Option = { value: string; label: string; detail?: string; note?: ReactNode };
/** Large choices, one or several. `id` is the first choice, so a problem can send the focus there. */
export function Choices({ id, legend, hideLegend, options, value, onChange, multiple, disabled, columns }: {
  id: string; legend: string; hideLegend?: boolean; options: Option[]; value: string[]; onChange: (value: string[]) => void; multiple?: boolean; disabled?: boolean; columns?: boolean;
}) {
  const problem = useProblem(id);
  return (
    <fieldset className={styles.choices} disabled={disabled} data-columns={columns} aria-describedby={problem ? `${id}-error` : undefined}>
      <legend className={hideLegend ? "sr-only" : undefined}>{legend}</legend>
      <div>
        {options.map((option, index) => (
          <label key={option.value}>
            <input id={index ? undefined : id} type={multiple ? "checkbox" : "radio"} name={id} value={option.value} checked={value.includes(option.value)}
              onChange={() => onChange(!multiple ? [option.value] : value.includes(option.value) ? value.filter((item) => item !== option.value) : [...value, option.value])} />
            <span><strong>{option.label}</strong>{option.detail ? <small>{option.detail}</small> : null}</span>
            {option.note}
          </label>
        ))}
      </div>
      {problem ? <p id={`${id}-error`} role="alert" className={styles.error}>{problem}</p> : null}
    </fieldset>
  );
}

/** One box to tick, under a question. */
export function CheckField({ id, label, text, checked, disabled, onChange }: { id: string; label: string; text: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  const problem = useProblem(id);
  return (
    <fieldset className={styles.field} disabled={disabled}>
      <legend className="mb-1 font-semibold text-(--wb-ink-heading)">{label}</legend>
      <label className={styles.check}>
        <input id={id} type="checkbox" checked={checked} aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-error` : undefined} onChange={(event) => onChange(event.target.checked)} />{text}
      </label>
      {problem ? <p id={`${id}-error`} role="alert" className={styles.error}>{problem}</p> : null}
    </fieldset>
  );
}
