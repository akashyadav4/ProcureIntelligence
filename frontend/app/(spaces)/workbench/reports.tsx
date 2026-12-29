"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { at, datasets, reportsSchema, useContract } from "../shared/contract";
import styles from "../shared/spaces.module.css";
import { DataTable, DateText, PageHead, Pending } from "../shared/ui";

export function Reports() {
  const { data, error, retry } = useContract("workbench/reports", reportsSchema);
  return <>
    <PageHead title="Reports" intro="Built from your contracts, plans, suppliers and own sources."><Button asChild><Link href="/workbench/reports/new"><Plus aria-hidden="true" />New report</Link></Button></PageHead>
      {!data ? <Pending what="reports" error={error} retry={retry} /> : data.items.length ? <DataTable caption="My reports" rows={data.items} rowKey={({ id }) => id} columns={[
        { label: "Report", cell: ({ id, name }) => <><Link href={`/workbench/reports/${at(id)}`}>{name}</Link><small className="mono">{id}</small></> },
        { label: "Data", cell: (report) => report.datasets.map((item) => datasets[item]).join(", ") },
        { label: "Data checks", cell: ({ open_conflicts: open }) => (open ? <Link href="/workbench/checks">{open} {open === 1 ? "conflict" : "conflicts"}</Link> : "Clear") },
        { label: "Updated", cell: ({ updated_at }) => <DateText value={updated_at} /> },
      ]} /> : <p className={styles.muted}>No reports yet.</p>}
  </>;
}
