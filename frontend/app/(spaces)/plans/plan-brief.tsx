"use client";

import { Printer } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SourceItem } from "@/app/assistant/chat/sources-panel";
import { countryName } from "@/app/workspace/monitoring/monitoring-data";
import { codeLabel, methodLabel, monthsLabel, riskLabels } from "@/app/workspace/planning/plan-data";
import { at, briefSchema, reviewLabels, useContract } from "../shared/contract";
import styles from "../shared/spaces.module.css";
import { DataTable, DateText, PageHead, Pending, Tag } from "../shared/ui";
import { planUrl } from "./phases";
import { useBriefId } from "./use-brief";

const budgets: Record<string, string> = { within_approved: "Within the approved amount", above_approved: "Above the approved amount" };

export function PlanBrief({ planId }: { planId: string }) {
  const { id, error, retry } = useBriefId(planId);
  return <>
    <PageHead title="Planning brief" back={{ href: planUrl(planId), label: "The four phases" }}>{id ? <BriefActions /> : null}</PageHead>
    {id ? <BriefText briefId={id} /> : <Pending what="the brief" error={error} retry={retry} />}
  </>;
}

function BriefActions() {
  const [copied, setCopied] = useState("");
  return <>
    <p role="status" className={styles.saved}>{copied}</p>
    <Button type="button" variant="outline" onClick={() => navigator.clipboard.writeText(location.href).then(() => setCopied("Link copied."), () => setCopied("Copy the link from the address bar."))}>Copy link</Button>
    <Button type="button" onClick={() => print()}><Printer aria-hidden="true" />Print or save as PDF</Button>
  </>;
}

function BriefText({ briefId }: { briefId: string }) {
  const { data: brief, error, retry } = useContract(`briefs/${at(briefId)}`, briefSchema);
  if (!brief) return <Pending what="the brief" error={error} retry={retry} />;
  return (
    <article className={`${styles.card} ${styles.stack} mx-auto max-w-4xl gap-8!`}>
      <header>
        <div className={styles.rowApart}><h2 className="text-xl font-semibold">{brief.name}</h2><Tag>{brief.status === "signed" ? "Signed" : "Preview, not signed"}</Tag></div>
        <p className={styles.muted}>{[brief.country && countryName(brief.country), brief.sector && codeLabel(brief.sector), brief.method && methodLabel(brief.method)].filter(Boolean).join(", ")}</p>
      </header>
      <dl className={styles.fields}>
        <div><dt className={styles.muted}>Budget</dt><dd>{brief.budget_status ? budgets[brief.budget_status] ?? "Not checked yet" : "Not checked yet"}</dd></div>
        <div><dt className={styles.muted}>Delay risk</dt><dd>{brief.delay_risk ? riskLabels[brief.delay_risk] : "Not assessed"}</dd></div>
        <div><dt className={styles.muted}>Usual time to sign</dt><dd>{brief.predicted ? monthsLabel(brief.predicted) : "Not known"}</dd></div>
      </dl>
      {brief.milestones?.length ? <section><h3 className="mb-2 text-lg font-semibold">Key dates</h3><DataTable caption="Key dates" rows={brief.milestones} rowKey={({ name }) => name} columns={[
        { label: "Milestone", cell: ({ name }) => name }, { label: "Planned", cell: ({ planned_month: month }) => `Month ${month}` }, { label: "Similar projects", cell: ({ predicted: { low, high } }) => low === high ? `Month ${low}` : `Months ${low} to ${high}` },
      ]} /></section> : null}
      {brief.sections.map(({ id, title, content }) => <section key={id}><h3 className="mb-2 text-lg font-semibold">{title}</h3>{content.trim() ? <p className="whitespace-pre-wrap">{content}</p> : <p className={styles.muted}>Not written yet.</p>}</section>)}
      {brief.evidence.length ? <section><h3 className="mb-2 text-lg font-semibold">Evidence</h3><ul className={styles.lines}>{brief.evidence.map((source) => <li key={source.number}><SourceItem source={source} /></li>)}</ul></section> : null}
      <section><h3 className="mb-2 text-lg font-semibold">Sign-off</h3><DataTable caption="Sign-off" rows={brief.signatures} rowKey={({ person }) => person.id} columns={[
        { label: "Name", cell: ({ person }) => person.name }, { label: "Status", cell: ({ status }) => reviewLabels[status] }, { label: "Date", cell: ({ signed_at }) => <DateText value={signed_at} none="None" /> },
      ]} /></section>
    </article>
  );
}
