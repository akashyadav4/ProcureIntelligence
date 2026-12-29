"use client";

import { useState } from "react";
import { countryName, formatDate } from "@/app/workspace/monitoring/monitoring-data";
import { codeLabel, formatMoney, lessonsSchema, marketSchema, methodLabel, monthsLabel, sectors, whyMissing } from "@/app/workspace/planning/plan-data";
import { planPath, usePlanData } from "@/app/workspace/planning/use-plans";
import { at, expertsSchema, planSourcesSchema, send, useContract } from "../../shared/contract";
import { Choices, FieldError, Guide, StepForm } from "../../shared/guide";
import styles from "../../shared/spaces.module.css";
import { DataTable, Pending } from "../../shared/ui";
import { usePhaseSteps, type PhaseProps } from "../plan-phase";

type StepProps = PhaseProps & { moved: boolean; onBack?: () => void; onNext: () => void | Promise<void> };
const kinds = { reference_prices: "Reference prices", method_results: "Results by method" };

/** Phase 1: the project, lessons from similar projects, and the market. */
export function UnderstandPhase(props: PhaseProps) {
  const { plan, complete } = props;
  const sources = useContract(`workspace/plans/${at(plan.id)}/sources`, planSourcesSchema);
  const linked = sources.data?.items.filter(({ section }) => section === "market") ?? [];
  const { steps, current, go, moved, back, forward } = usePhaseSteps("understand", plan, {
    setup: { answer: `${countryName(plan.country)}, ${codeLabel(plan.sector)}` },
    market: { done: linked.length > 0, answer: linked.map(({ kind }) => kinds[kind as keyof typeof kinds] ?? codeLabel(kind)).join(", ") },
  });
  const step = { ...props, moved, onBack: back };
  return (
    <Guide title="Understand" steps={steps} current={current} onStep={go}>
      {current === "setup" ? <Setup key="setup" {...step} onNext={forward} /> : null}
      {current === "lessons" ? <Lessons key="lessons" {...step} onNext={forward} /> : null}
      {current === "market" ? sources.data
        ? <Market key="market" {...step} linked={linked.map(({ kind }) => kind)} onNext={complete} />
        : <Pending what="the evidence" error={sources.error} retry={sources.retry} /> : null}
    </Guide>
  );
}

function Setup({ plan, locked, save, moved, onNext }: StepProps) {
  const [sector, setSector] = useState(plan.sector);
  return (
    <StepForm moved={moved} title="Is this project setup right?" intro="PRISM uses it to choose similar projects." onNext={async () => {
      if (!locked && sector !== plan.sector) await save({ sector });
      return onNext();
    }}>
      <dl className={styles.fields}>
        <div><dt className={styles.muted}>Country</dt><dd>{countryName(plan.country)}</dd></div>
        <div><dt className={styles.muted}>Category</dt><dd>{plan.category ? codeLabel(plan.category) : "Not set"}</dd></div>
        <div><dt className={styles.muted}>Your role</dt><dd>{plan.user_role ? codeLabel(plan.user_role) : "Not set"}</dd></div>
        {plan.project_id ? <div><dt className={styles.muted}>Project</dt><dd className="mono">{plan.project_id}</dd></div> : null}
      </dl>
      <Choices id="setup-sector" legend="Sector" columns disabled={locked} options={[...new Set([plan.sector, ...sectors])].sort().map((code) => ({ value: code, label: codeLabel(code) }))} value={[sector]} onChange={([code]) => setSector(code)} />
    </StepForm>
  );
}

function Lessons({ plan, moved, onBack, onNext }: StepProps) {
  const lessons = usePlanData(planPath(plan.id, "lessons"), lessonsSchema);
  const people = useContract(`experts?plan_id=${at(plan.id)}`, expertsSchema);
  return (
    <StepForm moved={moved} title="What did similar projects learn?" intro="Read these before you choose a method." onBack={onBack} onNext={onNext}>
      {!lessons.data ? <Pending what="lessons" error={lessons.error} retry={lessons.retry} />
        : lessons.data.items.length ? <ul className={styles.lines}>
          {lessons.data.items.map(({ text, citation }) => <li key={citation.number}><p>{text}</p><p className={styles.muted}>Source: {[citation.title, citation.locator].filter(Boolean).join(", ")}</p></li>)}
        </ul> : <p className={styles.muted}>{whyMissing(lessons.data, "lessons") ?? "No lessons were found for similar projects."}</p>}
      <div>
        <h3>Colleagues with experience</h3>
        {!people.data ? <Pending what="colleagues" error={people.error} retry={people.retry} />
          : !people.data.items.length ? <p className={styles.muted}>{whyMissing(people.data, "experts") ?? "No colleagues were found."}</p> : <ul className={styles.lines}>{people.data.items.map(({ id, title, type, similar_project_count: count }) => <li key={id} className={styles.rowApart}><span>{title}</span><span className={styles.muted}>{type === "community" ? "Community" : count ? `${count} similar projects` : "Person"}</span></li>)}</ul>}
      </div>
    </StepForm>
  );
}

function Market({ plan, locked, moved, linked, onBack, onNext }: StepProps & { linked: string[] }) {
  const { data, error, retry } = usePlanData(planPath(plan.id, "market"), marketSchema);
  const [chosen, setChosen] = useState(linked);
  return (
    <StepForm moved={moved} title="Which market evidence supports this plan?" intro="Your choice goes into the market section. A plan needs at least one item before review." next="Finish Understand" onBack={onBack} onNext={async () => {
      if (!locked) {
        if (!chosen.length) throw new FieldError("market-evidence", "Choose at least one item.");
        const added = chosen.filter((kind) => !linked.includes(kind));
        if (added.length) await send("POST", `workspace/plans/${at(plan.id)}/sources`, planSourcesSchema, { section: "market", items: added.map((kind) => ({ kind })) });
      }
      return onNext();
    }}>
      {!data ? <Pending what="market data" error={error} retry={retry} /> : <>
        <Choices id="market-evidence" legend="Evidence to add" multiple columns disabled={locked} value={chosen}
          // The API can add evidence but not take it away, so an item that is already in the plan stays.
          onChange={(next) => setChosen([...new Set([...linked, ...next])])}
          options={Object.entries(kinds).map(([value, label]) => ({ value, label, detail: linked.includes(value) ? "Already in the plan" : undefined }))} />
        <div>
          <h3>Reference prices</h3>
          {data.reference_prices.length ? <DataTable caption="Reference prices" rows={data.reference_prices} rowKey={({ item, unit }) => item + unit} columns={[
            { label: "Item", cell: ({ item }) => item }, { label: "Unit", cell: ({ unit }) => unit },
            { label: "Low", number: true, cell: ({ low }) => formatMoney(low) }, { label: "High", number: true, cell: ({ high }) => formatMoney(high) },
          ]} /> : <p className={styles.muted}>{whyMissing(data, "reference_prices") ?? "No reference prices were found."}</p>}
        </div>
        <div>
          <h3>Results by method</h3>
          {data.method_results.length ? <DataTable caption="Results by method" rows={data.method_results} rowKey={({ method }) => method} columns={[
            { label: "Method", cell: ({ method }) => methodLabel(method) }, { label: "Typical duration", cell: ({ typical_duration }) => monthsLabel(typical_duration) },
            { label: "Average bidders", number: true, cell: ({ average_bidders }) => average_bidders ?? "Not known" },
          ]} /> : <p className={styles.muted}>{whyMissing(data, "method_results") ?? "No results by method were found."}</p>}
          {data.data_as_of ? <p className={`${styles.muted} mt-3`}>Source: contract records up to {formatDate(data.data_as_of)}.</p> : null}
        </div>
      </>}
    </StepForm>
  );
}
