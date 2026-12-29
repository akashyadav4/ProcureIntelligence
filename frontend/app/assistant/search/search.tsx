"use client";

import { BookmarkPlus, BookOpenText, Building2, FileSignature, FileText, FolderKanban, Globe, Search as SearchIcon, UserRound, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { AnswerBlocks } from "@/app/assistant/chat/answer-blocks";
import type { Answer } from "@/app/assistant/chat/chat-types";
import { SourceItem } from "@/app/assistant/chat/sources-panel";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { projectUrl } from "@/app/workspace/pixie/companion-navigation";
import { useSavedProjects } from "@/app/workspace/use-saved-projects";
import { messageOf } from "@/lib/api-client";
import { SaveAnswer } from "@/app/(spaces)/shared/save-answer";
import { answerSchema, searchSchema, searchTypes, send, useContract, type Hit } from "@/app/(spaces)/shared/contract";
import styles from "@/app/(spaces)/shared/spaces.module.css";
import { Pending } from "@/app/(spaces)/shared/ui";
import { Why } from "@/app/(spaces)/shared/why";
import { readFilters, searchUrl, type Filters } from "./filters";
import { GuidedApproach } from "./guided-approach";
import { SearchFilters } from "./search-filters";
import own from "./search.module.css";

const examples = ["How long do water tenders take?", "Early site surveys", "Water supply projects in Kenya"];
const kinds: Record<Hit["type"], { one: string; many: string; Icon: LucideIcon }> = {
  project: { one: "Project", many: "Projects", Icon: FolderKanban },
  contract: { one: "Contract", many: "Contracts", Icon: FileSignature },
  document: { one: "Document", many: "Documents", Icon: FileText },
  supplier: { one: "Supplier", many: "Suppliers", Icon: Building2 },
  lesson: { one: "Lesson", many: "Lessons", Icon: BookOpenText },
  person: { one: "Person", many: "People", Icon: UserRound },
  country: { one: "Country", many: "Countries", Icon: Globe },
};
/** The kinds that get their own row of cards under the results. */
const inCards: Hit["type"][] = ["lesson", "person"];

export function Search() {
  const params = useSearchParams();
  const q = params.get("q")?.trim() ?? "";
  const view = ["answer", ...searchTypes].find((item) => item === params.get("type")) as Hit["type"] | "answer" | undefined;
  const filters = readFilters(params);
  if (q) return <><h1 className="sr-only">Search results for {q}</h1><SearchBox key={q} q={q} filters={filters} /><Results key={`results ${q}`} q={q} view={view} filters={filters} /></>;
  return <SearchHome />;
}

function SearchHome() {
  const [filters, setFilters] = useState<Filters>({});
  return (
    <div className={own.home}>
      <h1>What do you want to find?</h1>
      <SearchBox q="" filters={filters} />
      <SearchFilters filters={filters} onChange={setFilters} />
      <p className={styles.muted}>Use a keyword, a project ID or a full question. For example:</p>
      <ul className={own.examples}>{examples.map((text) => <li key={text}><Link href={searchUrl(text, undefined, filters)}>{text}</Link></li>)}</ul>
      <GuidedApproach />
    </div>
  );
}

function SearchBox({ q, filters }: { q: string; filters?: Filters }) {
  const router = useRouter();
  const [words, setWords] = useState(q);
  const input = useRef<HTMLInputElement>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (words.trim()) router.push(searchUrl(words.trim(), undefined, filters));
  }
  return (
    <form role="search" onSubmit={submit} className={own.box}>
      <input ref={input} type="search" aria-label="Search PRISM" placeholder="Search projects, lessons, documents and suppliers" value={words} onChange={(event) => setWords(event.target.value)} />
      {words ? <button type="button" aria-label="Clear search" onClick={() => { setWords(""); input.current?.focus(); }}><X size={20} aria-hidden="true" /></button> : null}
      <button type="submit" aria-label="Search" className={own.go}><SearchIcon size={20} aria-hidden="true" /></button>
    </form>
  );
}

/** The last answer stays until the next one is here, so the page does not jump when a filter changes. */
function useResults(q: string, type: string, filters: Filters, limit?: string) {
  const { data, error, retry } = useContract(`search?${new URLSearchParams({ q, type, ...filters, ...(limit && { limit }) })}`, searchSchema);
  const [last, setLast] = useState(data);
  if (data && data !== last) setLast(data);
  return { data: data ?? (error ? undefined : last), counts: (data ?? last)?.type_counts ?? {}, waiting: !data && !error, error, retry };
}

function Results({ q, view, filters }: { q: string; view?: Hit["type"] | "answer"; filters: Filters }) {
  const router = useRouter();
  const { data, counts, waiting, error, retry } = useResults(q, "all", filters);
  const answer = useAnswer(q, filters);
  const saved = useSavedProjects();
  const tabs = [
    { id: undefined, label: "All" }, { id: "answer", label: "AI answer" },
    ...searchTypes.filter((type) => counts[type] || type === view).map((id) => ({ id, label: kinds[id].many })),
  ];
  const all = data?.items ?? [];
  const cards = inCards.map((type) => ({ type, items: all.filter((hit) => hit.type === type) })).filter(({ items }) => items.length);
  const rest = all.filter(({ type }) => !inCards.includes(type));
  const total = view && view !== "answer" ? counts[view] ?? 0 : Object.values(counts).reduce((sum, count) => sum + count, 0);
  const filtered = Object.keys(filters).length > 0;
  return <>
    <nav className={own.tabs} aria-label="Kind of result">
      <ul>{tabs.map(({ id, label }) => <li key={label}><Link href={searchUrl(q, id, filters)} aria-current={view === id ? "page" : undefined}>{label}</Link></li>)}</ul>
    </nav>
    <SearchFilters filters={filters} onChange={(next) => router.push(searchUrl(q, view, next), { scroll: false })} status={view === "answer" || !data || waiting ? "" : `${total} ${total === 1 ? "result" : "results"}`} />
    <div className={own.page}>
      {view === "answer" ? <AiAnswer {...answer} q={q} full /> : view ? <OneKind key={view} q={q} type={view} filters={filters} saved={saved} /> : <>
        <AiAnswer {...answer} q={q} moreHref={searchUrl(q, "answer", filters)} />
        {!data ? <Pending what="results" error={error} retry={retry} /> : <div className={own.found} aria-busy={waiting}>
          {rest.length ? <ResultList items={rest} words={q} saved={saved} /> : null}
          {cards.map(({ type, items }) => <CardRow key={type} type={type} items={items} count={counts[type] ?? items.length} words={q} moreHref={searchUrl(q, type, filters)} />)}
          {all.length ? null : <Nothing filtered={filtered} />}
        </div>}
      </>}
    </div>
  </>;
}

const Nothing = ({ filtered }: { filtered: boolean }) => <p className={styles.muted}>{filtered ? "Nothing matches with these filters. Change or clear them to see more." : "Nothing matches. Try fewer or different words."}</p>;

/** One kind has its own request, because the first page of all results may not hold every one of them. */
function OneKind({ q, type, filters, saved }: { q: string; type: Hit["type"]; filters: Filters; saved: Map<string, string> }) {
  const { data, waiting, error, retry } = useResults(q, type, filters, "100");
  if (!data) return <Pending what="results" error={error} retry={retry} />;
  return <div className={own.found} aria-busy={waiting}>{data.items.length ? <ResultList items={data.items} words={q} saved={saved} /> : <Nothing filtered={Object.keys(filters).length > 0} />}</div>;
}

function ResultList({ items, words, saved }: { items: Hit[]; words: string; saved: Map<string, string> }) {
  return <ol className={own.results}>{items.map((hit) => <li key={hit.type + hit.id}><Result hit={hit} words={words} savedId={saved.get(hit.id)} /></li>)}</ol>;
}

const languages = new Intl.DisplayNames(["en"], { type: "language" });
const placeOf = (hit: Hit) => ["PRISM", kinds[hit.type].many, hit.document_id ?? (hit.type === "project" ? hit.id : null)].filter(Boolean).join(" › ");
const hrefOf = (hit: Hit) => (hit.document_id ? `/documents/${encodeURIComponent(hit.document_id)}` : undefined);

/** Puts the searched words in bold. */
function Found({ text, words }: { text: string; words: string }) {
  const parts = words.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 3);
  if (!parts.length) return text;
  return text.split(new RegExp(`(${parts.join("|")})`, "giu")).map((part, index) => (index % 2 ? <b key={index}>{part}</b> : part));
}

function Result({ hit, words, savedId }: { hit: Hit; words: string; savedId?: string }) {
  const { one, Icon } = kinds[hit.type];
  const href = hrefOf(hit) ?? (hit.type === "project" && savedId ? projectUrl(savedId) : undefined);
  const counts = Object.entries(hit.counts ?? {}).filter(([, count]) => count);
  return (
    <article className={own.result}>
      <div className={own.source}><span className={own.mark}><Icon size={18} aria-hidden="true" /></span><div><p>{one}</p><p className={styles.muted}>{placeOf(hit)}</p></div></div>
      <h2>{href ? <Link href={href}>{hit.title}</Link> : hit.title}</h2>
      {hit.snippet ? <p className={own.snippet}><Found text={hit.snippet} words={words} /></p> : null}
      {counts.length || hit.original_language ? <p className={styles.muted}>{[...counts.map(([name, count]) => `${count} ${codeLabel(name).toLowerCase()}`), hit.original_language && `Translated from ${languages.of(hit.original_language)}`].filter(Boolean).join(" · ")}</p> : null}
    </article>
  );
}

function CardRow({ type, items, count, words, moreHref }: { type: Hit["type"]; items: Hit[]; count: number; words: string; moreHref: string }) {
  const { many, Icon } = kinds[type];
  return (
    <section>
      <div className={own.rowHead}><h2>{many}</h2>{count > 3 ? <Link className={styles.link} href={moreHref}>See all {count}</Link> : null}</div>
      <ul className={own.cards}>{items.slice(0, 3).map((hit) => {
        const href = hrefOf(hit);
        const inside: ReactNode = <><span className={own.mark}><Icon size={18} aria-hidden="true" /></span><strong>{hit.title}</strong>{hit.snippet ? <span className={styles.muted}><Found text={hit.snippet} words={words} /></span> : null}</>;
        return <li key={hit.id}>{href ? <Link href={href}>{inside}</Link> : <div>{inside}</div>}</li>;
      })}</ul>
    </section>
  );
}

type AnswerState = { answer?: Answer; error?: string; waiting: boolean; retry: () => void };

/** Asked for on its own, so the results do not wait for it. */
function useAnswer(q: string, filters: Filters): AnswerState {
  const [state, setState] = useState<{ wanted?: string; answer?: Answer; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const wanted = JSON.stringify({ q, filters });
  useEffect(() => {
    let current = true;
    send("POST", "search/answer", answerSchema, JSON.parse(wanted)).then(
      ({ data }) => { if (current) setState({ wanted, answer: data }); },
      (error) => { if (current) setState({ wanted, error: messageOf(error) }); },
    );
    return () => { current = false; };
  }, [wanted, attempt]);
  const waiting = state.wanted !== wanted;
  return { answer: state.answer, error: waiting ? undefined : state.error, waiting, retry: () => { setState({}); setAttempt((value) => value + 1); } };
}

/** The answer above the results. The AI answer tab shows all of it, with its charts and sources. */
function AiAnswer({ q, answer, error, waiting, retry, full, moreHref }: AnswerState & { q: string; full?: boolean; moreHref?: string }) {
  return (
    <section className={own.answer} aria-labelledby="ai-answer">
      <div className={own.rowHead}><h2 id="ai-answer">AI answer</h2>{answer ? <div className={styles.row}>
        {answer.claim_id ? <Why claimId={answer.claim_id} subject="answer" /> : null}
        <SaveAnswer answer={{ ...answer, question: q }} trigger={<Button type="button" variant="outline"><BookmarkPlus aria-hidden="true" />Save</Button>} />
      </div> : null}</div>
      {!answer ? <Pending what="an answer" error={error} retry={retry} /> : <div className={`${styles.stack} ${own.found}`} aria-busy={waiting}>
        <p className={own.answerText}>{answer.text}</p>
        {full ? <>
          <AnswerBlocks blocks={answer.blocks} citations={answer.citations} />
          {answer.citations.length ? <div><h3 className="mb-2 font-semibold">Sources</h3><ul className={styles.lines}>{answer.citations.map((source) => <li key={source.number}><SourceItem source={source} /></li>)}</ul></div> : null}
          <div><Button asChild variant="outline"><Link href={`/assistant?ask=${encodeURIComponent(q)}`}>Ask more in a chat</Link></Button></div>
        </> : moreHref ? <p><Link className={styles.link} href={moreHref}>Show charts and sources</Link></p> : null}
      </div>}
    </section>
  );
}
