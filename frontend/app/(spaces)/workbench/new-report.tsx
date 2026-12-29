"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { at, datasets, reportSchema, send, templatesSchema, useContract, type Dataset, type ReportBlock } from "../shared/contract";
import { Choices, Field, FieldError, Guide, StepForm, type GuideStep } from "../shared/guide";
import styles from "../shared/spaces.module.css";
import { PageHead, Pending } from "../shared/ui";
import { AddBlock, BlockView } from "./report-blocks";

const starters: Record<string, { data: Dataset[]; blocks: ReportBlock[] }> = {
  portfolio_summary: { data: ["contracts"], blocks: [{ id: "blk_sector", type: "chart", title: "Number of contracts by sector", dataset: "contracts", measure: "contract_count", group_by: "sector", period: "last_12_months", chart_type: "bar" }] },
  predicted_vs_actual: { data: ["contracts", "plans"], blocks: [{ id: "blk_duration", type: "chart", title: "Average duration by method", dataset: "contracts", measure: "duration_months", group_by: "method", period: "last_12_months", chart_type: "bar" }] },
};

export function NewReport() {
  const router = useRouter();
  const templates = useContract("workbench/report-templates", templatesSchema);
  const [step, setStep] = useState("start");
  const [moved, setMoved] = useState(false);
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("");
  const [data, setData] = useState<Dataset[]>([]);
  const [blocks, setBlocks] = useState<ReportBlock[]>([]);
  const go = (id: string) => { setMoved(true); setStep(id); };
  const steps: GuideStep[] = [
    { id: "start", name: "Name and template", done: !!name.trim() && !!template, answer: name.trim() },
    { id: "data", name: "Data", done: data.length > 0, answer: data.map((item) => datasets[item]).join(", "), closed: !name.trim() || !template },
    { id: "content", name: "Content", done: blocks.length > 0, answer: blocks.length ? `${blocks.length} ${blocks.length === 1 ? "part" : "parts"}` : undefined, closed: !name.trim() || !template || !data.length },
  ];
  return <>
    <PageHead title="New report" back={{ href: "/workbench/reports", label: "All reports" }} />
    <Guide title="Your report" steps={steps} current={step} onStep={go}>
      {step === "start" ? <StepForm key="start" moved={moved} title="What is this report about?" onNext={() => {
        if (!name.trim()) throw new FieldError("report-name", "Enter a report name.");
        if (!template) throw new FieldError("report-template", "Choose a template.");
        go("data");
      }}>
        <Field id="report-name" label="Report name">{(props) => <input {...props} maxLength={150} value={name} onChange={(event) => setName(event.target.value)} />}</Field>
        {!templates.data ? <Pending what="templates" error={templates.error} retry={templates.retry} />
          : <Choices id="report-template" legend="Template" columns options={templates.data.items.map((item) => ({ value: item.id, label: item.name }))} value={template ? [template] : []} onChange={([id]) => {
            setTemplate(id);
            setData(starters[id]?.data ?? []);
            setBlocks(starters[id]?.blocks ?? []);
          }} />}
      </StepForm> : null}
      {step === "data" ? <StepForm key="data" moved={moved} title="Which data will it use?" onBack={() => go("start")} onNext={() => {
        if (!data.length) throw new FieldError("report-data", "Choose at least one kind of data.");
        setBlocks((all) => all.filter(({ dataset }) => !dataset || data.includes(dataset)));
        go("content");
      }}>
        <Choices id="report-data" legend="Data" hideLegend multiple columns options={Object.entries(datasets).map(([value, label]) => ({ value, label }))} value={data} onChange={(value) => setData(value as Dataset[])} />
      </StepForm> : null}
      {step === "content" ? <StepForm key="content" moved={moved} title="What should the report show?" next="Save report" onBack={() => go("data")} onNext={async () => {
        if (!blocks.length) throw new Error("Add at least one chart, table or text.");
        const { data: saved } = await send("POST", "workbench/reports", reportSchema, { name: name.trim(), datasets: data, blocks });
        router.push(`/workbench/reports/${at(saved.id)}`);
      }}>
        <AddBlock from={data} onAdd={(block) => setBlocks((all) => [...all, block])} />
        <div className={styles.stack} aria-live="polite">{blocks.map((block) => <BlockView key={block.id} block={block} onRemove={() => setBlocks((all) => all.filter(({ id }) => id !== block.id))} />)}</div>
      </StepForm> : null}
    </Guide>
  </>;
}
