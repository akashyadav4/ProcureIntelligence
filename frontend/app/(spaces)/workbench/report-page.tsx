"use client";

import { Printer } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { messageOf } from "@/lib/api-client";
import { at, datasets, reportSchema, send, useContract, type ReportBlock } from "../shared/contract";
import styles from "../shared/spaces.module.css";
import { Card, DateText, PageHead, Pending } from "../shared/ui";
import { AddBlock, BlockView } from "./report-blocks";

const back = { href: "/workbench/reports", label: "All reports" };

export function ReportPage({ id }: { id: string }) {
  const path = `workbench/reports/${at(id)}`;
  const { data: report, etag, error, retry, replace } = useContract(path, reportSchema);
  const [blocks, setBlocks] = useState<ReportBlock[]>();
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  if (!report) return <><PageHead title="Report" back={back} /><Pending what="the report" error={error} retry={retry} /></>;
  const shown = blocks ?? report.blocks;

  async function save() {
    if (state.busy || !report || !blocks) return;
    setState({ busy: true });
    try {
      const next = await send("PUT", path, reportSchema, { name: report.name, datasets: report.datasets, blocks }, etag);
      replace(next.data, next.etag);
      setBlocks(undefined);
      setState({});
    } catch (cause) {
      setState({ error: messageOf(cause) });
    }
  }
  return <>
    <PageHead title={report.name} back={back}>
      {blocks ? <>
        <Button type="button" variant="outline" onClick={() => { setBlocks(undefined); setState({}); }}>Cancel</Button>
        <Button type="button" aria-disabled={state.busy} onClick={save}>{state.busy ? "Saving…" : "Save report"}</Button>
      </> : <>
        <Button type="button" variant="outline" onClick={() => setBlocks(report.blocks)}>Edit report</Button>
        <Button type="button" onClick={() => print()}><Printer aria-hidden="true" />Print or save as PDF</Button>
      </>}
    </PageHead>
    <div className={`${styles.facts} -mt-4 mb-6`}>
      <span className="mono">{report.id}</span><span>{report.datasets.map((item) => datasets[item]).join(", ")}</span><span>Updated <DateText value={report.updated_at} /></span>
      {report.open_conflicts ? <Link className={styles.link} href="/workbench/checks">{report.open_conflicts} {report.open_conflicts === 1 ? "source conflict affects" : "source conflicts affect"} this report</Link> : null}
    </div>
    {state.error ? <p role="alert" className={`${styles.error} mb-4`}>{state.error}</p> : null}
    <div className={styles.stack}>
      {blocks ? <Card title="Add to this report"><AddBlock from={report.datasets} onAdd={(block) => setBlocks([...blocks, block])} /></Card> : null}
      {shown.length ? shown.map((block) => <BlockView key={block.id} block={block} onRemove={blocks ? () => setBlocks(blocks.filter((item) => item.id !== block.id)) : undefined} />) : <p className={styles.muted}>This report is empty.</p>}
    </div>
  </>;
}
