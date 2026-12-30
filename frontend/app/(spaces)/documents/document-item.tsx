"use client";

import { ExternalLink, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { AnswerBlocks } from "@/app/assistant/chat/answer-blocks";
import { Button } from "@/components/ui/button";
import { sourceUrl } from "@/app/workspace/monitoring/monitoring-data";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { artifactSchema, askUrl, at, documentSchema, useContract } from "../shared/contract";
import styles from "../shared/spaces.module.css";
import { Card, PageHead, Pending } from "../shared/ui";
import { Facts } from "./facts";
import { DeleteItem, Note } from "./note";

const languages = new Intl.DisplayNames(["en"], { type: "language" });
const backTo = (tab: string, label: string) => ({ href: `/documents?tab=${tab}`, label });

/** A note, an artifact or a source document. The start of the ID says which. */
export function DocumentItem({ id }: { id: string }) {
  if (/^note-/i.test(id)) return <Note id={id} />;
  if (/^art(?:ifact)?-/i.test(id)) return <Artifact id={id} />;
  return <Source id={id} />;
}

const Ask = ({ name, what }: { name: string; what: string }) => <Button asChild variant="outline"><Link href={askUrl(`About the ${what} “${name}”: `)}><MessagesSquare aria-hidden="true" />Ask about this {what}</Link></Button>;

function Artifact({ id }: { id: string }) {
  const { data, error, retry } = useContract(`workspace/artifacts/${at(id)}`, artifactSchema);
  const back = backTo("artifacts", "All artifacts");
  if (!data) return <><PageHead title="Artifact" back={back} /><Pending what="the artifact" error={error} retry={retry} /></>;
  return <>
    <PageHead title={data.name} back={back}><Ask name={data.name} what="artifact" /><DeleteItem path={`workspace/artifacts/${at(id)}`} name={data.name} what="artifact" after={back.href} /></PageHead>
    <Facts id={id} plan={data.plan_id} tags={data.tags} date={data.created_at} />
    {data.content ? <AnswerBlocks blocks={[data.content]} citations={data.citations ?? []} /> : <Card title={codeLabel(data.kind)}><p className="wrap-anywhere whitespace-pre-wrap">{data.text ?? "This artifact has no preview."}</p></Card>}
  </>;
}

function Source({ id }: { id: string }) {
  const { data, error, retry } = useContract(`documents/${at(id)}`, documentSchema);
  const back = backTo("documents", "All source documents");
  if (!data) return <><PageHead title="Source document" back={back} /><Pending what="the document" error={error} retry={retry} /></>;
  return <>
    <PageHead title={data.name} back={back}>{sourceUrl(data.url) ? <Button asChild variant="outline"><a href={sourceUrl(data.url)} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" />Open original document</a></Button> : null}<Ask name={data.name} what="document" /></PageHead>
    <Facts id={id} plan={data.plan_id} tags={data.tags} date={data.updated_at} />
    <Card title={data.format === "document" ? "Highlighted passages" : codeLabel(data.format)}>
      {data.original_language && data.translated ? <p className={`${styles.muted} mb-4`}>Translated from {languages.of(data.original_language)}.</p> : null}
      {data.passages.length ? <ul className={styles.lines}>{data.passages.map(({ locator, text }, index) => <li key={index}><p className={styles.muted}>{locator}</p><blockquote>{text}</blockquote></li>)}</ul>
        : data.extension_id ? <p>You added this {data.format === "model" ? "model" : "data"}.</p>
        : <p className={styles.muted}>No passages are highlighted.</p>}
    </Card>
  </>;
}
