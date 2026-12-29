"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { codeLabel, methodLabel, monthsLabel, riskLabels, stepLabels } from "@/app/workspace/planning/plan-data";
import { StatusBadge } from "@/app/workspace/planning/status-badge";
import { messageOf } from "@/lib/api-client";
import { at, briefSchema, checkSchema, expertsSchema, finish, read, reviewLabels, reviewSchema, reviewsSchema, riskSchema, send, useContract, whyMissing, type Check } from "../../shared/contract";
import { CheckField, Field, FieldError, Guide, StepForm } from "../../shared/guide";
import styles from "../../shared/spaces.module.css";
import { DataTable, Pending, Tag } from "../../shared/ui";
import { usePhaseSteps, type PhaseProps } from "../plan-phase";
import { planUrl } from "../phases";
import { useBriefId } from "../use-brief";
import { Findings } from "./findings";

const Why = dynamic(() => import("../../shared/why").then((module) => module.Why));

export function ReviewPhase(props: PhaseProps) {
  const brief = useBriefId(props.plan.id);
  return brief.id || brief.error ? <Review key={brief.id} {...props} briefId={brief.id} problem={brief.error} retryBrief={brief.retry} /> : <Pending what="the review" retry={brief.retry} />;
}

/** Phase 4: the risk score, a check of the whole plan, the reviewers and the signature. The last two need the plan's brief. */
function Review(props: PhaseProps & { briefId?: string; problem?: string; retryBrief: () => void }) {
  const { plan, locked, briefId, problem, retryBrief } = props;
  const [version, setVersion] = useState(0);
  const { data, error, retry } = useContract(briefId ? `briefs/${at(briefId)}/reviews` : null, reviewsSchema, version);
  const reviews = data?.items ?? [];
  const waiting = reviews.some(({ status }) => status === "waiting");
  const approved = reviews.length > 0 && reviews.every(({ status }) => status === "approved");
  const signed = plan.status === "signed";

  // Reviewers answer on their own time, so an open request is looked up again while the page is on screen.
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => { if (!document.hidden) setVersion((value) => value + 1); }, 5_000);
    return () => clearInterval(timer);
  }, [waiting]);

  const { steps, current, go, moved, back, forward } = usePhaseSteps("review", plan, {
    reviewers: { done: approved, answer: reviews.length ? `${reviews.filter(({ status }) => status === "approved").length} of ${reviews.length} approved` : undefined },
    sign: { done: signed, answer: signed ? "Signed" : undefined },
  });
  return (
    <Guide title="Review and sign" steps={steps} current={current} onStep={go}>
      {current === "risk" ? <Risk key="risk" planId={plan.id} moved={moved} onNext={forward} /> : null}
      {current === "wording" ? <PlanCheck key="wording" planId={plan.id} moved={moved} onBack={back} onNext={forward} /> : null}
      {current === "reviewers" ? <StepForm key="reviewers" moved={moved} title="Who will review this plan?" intro="You can sign when every reviewer has approved it." onBack={back} onNext={forward}>
        {!data ? <Pending what="reviewers" error={problem ?? error} retry={briefId ? retry : retryBrief} />
          : <div aria-live="polite">{reviews.length ? <DataTable caption="Reviewers" rows={reviews} rowKey={({ id }) => id} columns={[
            { label: "Reviewer", cell: ({ reviewer }) => reviewer.name }, { label: "Status", cell: ({ status }) => <Tag>{reviewLabels[status]}</Tag> }, { label: "Comment", cell: ({ comment }) => comment || <span className={styles.muted}>None</span> },
          ]} /> : <p className={styles.muted}>Nobody has been asked yet.</p>}</div>}
        {locked || !briefId ? null : <AskReviewer plan={plan.id} briefId={briefId} asked={reviews.map(({ reviewer }) => reviewer.id)} onAsked={() => setVersion((value) => value + 1)} />}
      </StepForm> : null}
      {current === "sign" && !briefId ? <StepForm key="no-brief" moved={moved} title="Sign off this plan" onBack={back} onNext={retryBrief} next="Try again"><Pending what="the brief" error={problem} retry={retryBrief} /></StepForm> : null}
      {current === "sign" && briefId ? <Sign key="sign" {...props} briefId={briefId} moved={moved} onBack={back} approved={approved} waiting={reviews.filter(({ status }) => status !== "approved").length} asked={reviews.length} /> : null}
    </Guide>
  );
}

type Moves = { moved: boolean; onBack?: () => void; onNext: () => void };

function Risk({ planId, ...moves }: Moves & { planId: string }) {
  const { data, error, retry } = useContract(`workspace/plans/${at(planId)}/risks`, riskSchema);
  return (
    <StepForm {...moves} title="How risky is this plan?">
      {!data ? <Pending what="the risk score" error={error} retry={retry} /> : <>
        {data.overall ? <div className={styles.row}><StatusBadge tone={data.overall}>{riskLabels[data.overall]} risk overall</StatusBadge>{data.claim_id ? <Why claimId={data.claim_id} subject="score" /> : null}</div>
          : <p>Not assessed. {whyMissing(data, "overall")}</p>}
        <ul className={styles.lines}>{data.parts.map(({ kind, level }) => <li key={kind} className={styles.rowApart}><span>{kind === "re_bid" ? "Repeat tender" : codeLabel(kind)}</span><StatusBadge tone={level}>{riskLabels[level]}</StatusBadge></li>)}</ul>
      </>}
    </StepForm>
  );
}

function PlanCheck({ planId, ...moves }: Moves & { planId: string }) {
  const [state, setState] = useState<{ busy?: boolean; findings?: Check["findings"]; error?: string }>({});
  async function run() {
    if (state.busy) return;
    setState({ busy: true });
    try {
      const path = `workspace/plans/${at(planId)}`;
      const { data } = await send("POST", `${path}/plan-check`, checkSchema);
      setState({ findings: (await finish(data, () => read(`${path}/checks/${at(data.id)}`, checkSchema))).findings });
    } catch (error) {
      setState({ error: messageOf(error) });
    }
  }
  return (
    <StepForm {...moves} title="Is the plan ready to share?" intro="PRISM compares it with similar plans and looks for vague wording.">
      <div><Button type="button" variant="outline" aria-disabled={state.busy} onClick={run}>{state.busy ? "Checking…" : state.findings ? "Check again" : "Check this plan"}</Button></div>
      <div aria-live="polite">
        {state.error ? <p className={styles.error}>{state.error}</p> : null}
        {state.findings ? <Findings findings={state.findings} planId={planId} /> : null}
      </div>
    </StepForm>
  );
}

function AskReviewer({ plan, briefId, asked, onAsked }: { plan: string; briefId: string; asked: string[]; onAsked: () => void }) {
  const { data, error, retry } = useContract(`experts?plan_id=${at(plan)}`, expertsSchema);
  const [reviewer, setReviewer] = useState("");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<{ busy?: boolean; error?: string; sent?: string }>({});
  if (!data) return <Pending what="people" error={error} retry={retry} />;
  const people = data.items.filter(({ type, id }) => type === "person" && !asked.includes(id));
  if (!people.length) return <p className={styles.muted}>{whyMissing(data, "experts") ?? "Everyone on the list has been asked."}</p>;
  async function ask() {
    if (state.busy) return;
    if (!reviewer) return setState({ error: "Choose a reviewer." });
    setState({ busy: true });
    try {
      const { data: review } = await send("POST", `briefs/${at(briefId)}/reviews`, reviewSchema, { reviewer_id: reviewer, ...(message.trim() && { message: message.trim() }) });
      setState({ sent: `Asked ${review.reviewer.name}.` });
      setReviewer("");
      setMessage("");
      onAsked();
    } catch (problem) {
      setState({ error: messageOf(problem) });
    }
  }
  return (
    <div className={styles.stack}>
      <h3 className="mb-0!">Ask for a review</h3>
      <div className={styles.fields}>
        <Field id="reviewer" label="Reviewer">{(props) => <select {...props} value={reviewer} onChange={(event) => setReviewer(event.target.value)}><option value="">Choose a person</option>{people.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}</select>}</Field>
        <Field id="review-message" label="Message (optional)">{(props) => <input {...props} maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} />}</Field>
      </div>
      <div className={styles.row}><Button type="button" variant="outline" aria-disabled={state.busy} onClick={ask}>{state.busy ? "Sending…" : "Send request"}</Button>
        <p role="status" className={styles.saved}>{state.sent}</p>{state.error ? <p role="alert" className={styles.error}>{state.error}</p> : null}</div>
    </div>
  );
}

function Sign({ plan, briefId, reload, moved, onBack, approved, waiting, asked }: PhaseProps & { briefId: string; moved: boolean; onBack?: () => void; approved: boolean; waiting: number; asked: number }) {
  const signed = plan.status === "signed";
  // The version loads again when a review comes in, because signing needs the latest one.
  const { data: brief, etag, error, retry } = useContract(`briefs/${at(briefId)}`, briefSchema, `${plan.status}|${waiting}`);
  const [sure, setSure] = useState(false);
  const router = useRouter();
  return (
    <StepForm moved={moved} title={signed ? "This plan is signed" : "Sign off this plan"} intro={signed ? undefined : "After you sign, the plan and its brief can only be read."} next={signed ? "Open signed brief" : "Sign plan"} onBack={onBack} onNext={async () => {
      if (!signed) {
        if (plan.step !== "review") throw new Error(`Finish ${stepLabels[plan.step]} first. You can sign when the first three phases are done.`);
        if (!approved) throw new Error(asked ? `${waiting} ${waiting === 1 ? "review is" : "reviews are"} still open. You can sign when all are approved.` : "Ask for a review first.");
        if (!sure) throw new FieldError("sign-sure", "Read the brief and tick this box first.");
        await send("POST", `briefs/${at(briefId)}/sign-off`, briefSchema, {}, etag);
        reload();
        return;
      }
      router.push(planUrl(plan.id, "brief"));
    }}>
      {!brief ? <Pending what="the brief" error={error} retry={retry} /> : <>
        <dl className={styles.fields}>
          <div><dt className={styles.muted}>Method</dt><dd>{brief.method ? methodLabel(brief.method) : "Not set"}</dd></div>
          <div><dt className={styles.muted}>Usual time to sign</dt><dd>{brief.predicted ? monthsLabel(brief.predicted) : "Not known"}</dd></div>
          <div><dt className={styles.muted}>Delay risk</dt><dd>{brief.delay_risk ? riskLabels[brief.delay_risk] : "Not assessed"}</dd></div>
          <div><dt className={styles.muted}>Reviews</dt><dd>{asked ? `${asked - waiting} of ${asked} approved` : "None yet"}</dd></div>
        </dl>
        {signed ? null : <>
          <div><Button asChild variant="outline"><Link href={planUrl(plan.id, "brief")}>Read the brief</Link></Button></div>
          <CheckField id="sign-sure" label="Your confirmation" text="I have read the brief and it is correct" checked={sure} onChange={setSure} />
        </>}
      </>}
    </StepForm>
  );
}
