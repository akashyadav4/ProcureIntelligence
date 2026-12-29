"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/app/workspace/monitoring/monitoring-data";
import { ApiError } from "@/lib/api-client";
import styles from "./spaces.module.css";

export function PageHead({ title, intro, back, children }: { title: string; intro?: string; back?: { href: string; label: string }; children?: ReactNode }) {
  return (
    <header className={styles.pageHead}>
      <div>
        {back ? <BackLink {...back} /> : null}
        <h1>{title}</h1>
        {intro ? <p className={styles.intro}>{intro}</p> : null}
      </div>
      {children ? <div className={styles.actions}>{children}</div> : null}
    </header>
  );
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return <Link className={styles.back} href={href}><ArrowLeft size={16} aria-hidden="true" />{label}</Link>;
}

export function Card({ title, action, children, level = 2 }: { title: string; action?: ReactNode; children: ReactNode; level?: 2 | 3 }) {
  const Heading = `h${level}` as "h2" | "h3";
  return (
    <section className={styles.card}>
      <div className={styles.cardHead}><Heading>{title}</Heading>{action}</div>
      {children}
    </section>
  );
}

/** What shows until data arrives, or when it does not. */
export function Pending({ what, error, retry }: { what: string; error?: string | Error; retry: () => void }) {
  if (!error) return <p role="status" className={styles.muted}>Loading {what}…</p>;
  // Trying again does not help when the backend does not have this part.
  if (error instanceof ApiError && error.code === "not_available") return <p role="status" className={styles.muted}>{error.message}</p>;
  return <div className={styles.problem}><p role="alert">{typeof error === "string" ? error : error.message}</p><Button type="button" variant="outline" onClick={retry}>Try again</Button></div>;
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className={styles.tag}>{children}</span>;
}

/** Links that switch between the parts of one page. */
export function PageTabs({ label, tabs, current }: { label: string; tabs: { id: string; label: string; href: string; count?: number }[]; current: string }) {
  return (
    <nav className={styles.tabs} aria-label={label}>
      {tabs.map((tab) => <Link key={tab.id} href={tab.href} aria-current={tab.id === current ? "page" : undefined}>{tab.label}{tab.count === undefined ? null : <span className={styles.tabCount}>{tab.count.toLocaleString("en-US")}</span>}</Link>)}
    </nav>
  );
}

type Column<T> = { label: string; number?: boolean; cell: (row: T) => ReactNode };
/** A table that becomes one block per row on a phone. The first column names the row. */
export function DataTable<T>({ caption, columns, rows, rowKey }: { caption: string; columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string }) {
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table} role="table">
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup"><tr role="row">{columns.map(({ label, number }) => <th key={label} role="columnheader" scope="col" data-number={number}>{label}</th>)}</tr></thead>
        <tbody role="rowgroup">
          {rows.map((row) => (
            <tr key={rowKey(row)} role="row">
              {columns.map(({ label, number, cell }, index) => index
                ? <td key={label} role="cell" data-label={label} data-number={number}><span>{cell(row)}</span></td>
                : <th key={label} role="rowheader" scope="row">{cell(row)}</th>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DateText({ value, none = "Not set" }: { value: string | null | undefined; none?: string }) {
  return value ? <time dateTime={value}>{formatDate(value)}</time> : <span className={styles.muted}>{none}</span>;
}

export function Modal({ title, intro, trigger, open, onOpenChange, children }: { title: string; intro: string; trigger: ReactNode; open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="ui-dialog-overlay z-50!" />
        <Dialog.Content className={`ui-dialog z-50! ${styles.modal}`}>
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Description>{intro}</Dialog.Description>
          {children}
          <Dialog.Close className="ui-dialog-close" aria-label="Close"><X aria-hidden className="size-4" /></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
