"use client";

import { ExternalLink, FileSearch } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { formatDate, sourceUrl } from "@/app/workspace/monitoring/monitoring-data";
import { Button } from "@/components/ui/button";
import { at, librarySchema, useContract, type Evidence, type LibraryDocument } from "../shared/contract";
import { Pending } from "../shared/ui";
import styles from "./document-library.module.css";
import { countTypes, filterNames, NO_TYPE, searchDocuments, type Filters, type Match } from "./library-search";

const AT_ONCE = 10;
const FEW = 5;
const TYPES_SHOWN = 5;
const kinds: [Evidence["kind"], string][] = [["statement", "Statements"], ["rating", "Ratings"], ["result", "Project targets"], ["change", "Project changes"], ["package", "Packages listed"], ["risk", "Risks found"]];
const typeName = (type: string) => (type === NO_TYPE ? "Type not recorded" : type);
const plural = (count: number, one: string) => `${count.toLocaleString("en-US")} ${one}${count === 1 ? "" : "s"}`;

/** The public documents with a search, and under each one what PRISM read from it. With `project`, only that project's. */
export function DocumentLibrary({ project }: { project?: string }) {
  const { data, error, retry } = useContract(project ? `document-library?project_id=${at(project)}` : "document-library", librarySchema);
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const filters = Object.fromEntries(filterNames.map((name) => [name, params.get(name) ?? ""])) as Filters;
  const search = (next: Partial<Filters>) => {
    const query = new URLSearchParams(params);
    for (const [name, value] of Object.entries(next)) if (value.trim()) query.set(name, value.trim()); else query.delete(name);
    router.push(`${pathname}?${query}`, { scroll: false });
  };
  if (!data) return <div className={styles.library}><Pending what="documents" error={error} retry={retry} /></div>;
  const key = filterNames.map((name) => filters[name]).join("|");
  const matches = searchDocuments(data.items, filters);
  // The types keep their own numbers when one of them is chosen, so another can be chosen next.
  const types = countTypes(searchDocuments(data.items, { ...filters, type: "" }).map(({ document }) => document));
  return (
    <section className={styles.library} aria-labelledby="document-search">
      <h2 id="document-search">Document search</h2>
      <SearchForm key={key} filters={filters} documents={data.items} project={project} search={search} />
      {types.length > 1 ? <div className={styles.types} role="group" aria-label="Documents by type">
        <button type="button" aria-pressed={!filters.type} onClick={() => search({ type: "" })}>All types <b>{types.reduce((sum, [, count]) => sum + count, 0)}</b></button>
        {types.filter(([type], index) => index < TYPES_SHOWN || type === filters.type).map(([type, count]) => <button key={type} type="button" aria-pressed={type === filters.type} onClick={() => search({ type })}>{typeName(type)} <b>{count}</b></button>)}
      </div> : null}
      <p role="status" className={styles.found}>{matches.length < data.items.length ? <>{matches.length} of {plural(data.items.length, "document")} match <button type="button" onClick={() => search(Object.fromEntries(filterNames.map((name) => [name, ""])))}>Clear the search</button></> : plural(matches.length, "matching document")}</p>
      {data.items.some(({ evidence }) => !evidence) ? <p className={styles.missing}>The evidence of some documents could not be read. Reload the page to try again.</p> : null}
      <Results key={`list ${key}`} matches={matches} topic={filters.topic} />
    </section>
  );
}

function SearchForm({ filters, documents, project, search }: { filters: Filters; documents: LibraryDocument[]; project?: string; search: (next: Partial<Filters>) => void }) {
  const id = useId();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    search(Object.fromEntries(filterNames.map((name) => [name, String(form.get(name) ?? "")])));
  };
  return (
    <form onSubmit={submit} role="search" aria-label="Documents">
      <div className={styles.fields}>
        {project ? null : <div><label htmlFor={`${id}code`}>Project ID</label><input id={`${id}code`} name="code" placeholder="Optional" defaultValue={filters.code} autoComplete="off" /></div>}
        <div><label htmlFor={`${id}type`}>Document type</label><select id={`${id}type`} name="type" defaultValue={filters.type}>
          <option value="">Any document type ({documents.length})</option>
          {countTypes(documents).map(([type, count]) => <option key={type} value={type}>{typeName(type)} ({count})</option>)}
        </select></div>
        <div><label htmlFor={`${id}topic`}>Topic</label><input id={`${id}topic`} name="topic" placeholder="A subject, such as borehole" defaultValue={filters.topic} autoComplete="off" /></div>
      </div>
      <details className={styles.more} open={!!(filters.from || filters.to || filters.evidence) || undefined}>
        <summary>Additional filters</summary>
        <div className={styles.fields}>
          <div><label htmlFor={`${id}from`}>Published from</label><input id={`${id}from`} type="date" name="from" defaultValue={filters.from} /></div>
          <div><label htmlFor={`${id}to`}>Published to</label><input id={`${id}to`} type="date" name="to" defaultValue={filters.to} /></div>
          <div><label htmlFor={`${id}evidence`}>Evidence</label><select id={`${id}evidence`} name="evidence" defaultValue={filters.evidence}><option value="">Any document</option><option value="yes">Only documents with evidence</option></select></div>
        </div>
      </details>
      <Button type="submit"><FileSearch aria-hidden="true" />Search documents</Button>
    </form>
  );
}

function Results({ matches, topic }: { matches: Match[]; topic: string }) {
  const [shown, setShown] = useState(AT_ONCE);
  if (!matches.length) return <p className={styles.none}>No documents match. Try another word or fewer filters.</p>;
  return <>
    <ul className={styles.list}>{matches.slice(0, shown).map(({ document, relevant }) => {
      const url = sourceUrl(document.url);
      return <li key={document.id}>
        <h3><Link href={`/documents/${at(document.id)}`}>{document.name}</Link></h3>
        <p className={styles.about}>{[document.type ?? typeName(NO_TYPE), `Published ${formatDate(document.published_on)}`, document.project_id].join(" · ")}</p>
        {url ? <a className={styles.open} href={url} target="_blank" rel="noreferrer">Open original document<ExternalLink size={16} aria-hidden="true" /><span className="sr-only"> (new tab)</span></a> : <p className={styles.about}>No link to the original document</p>}
        {relevant?.length ? <details className={styles.evidence}>
          <summary>View relevant evidence <span className={styles.count}>{topic && relevant.length < document.evidence!.length ? `${relevant.length} of ${document.evidence!.length}` : relevant.length}</span></summary>
          <EvidenceList items={relevant} />
        </details> : relevant ? <p className={styles.noEvidence}>Relevant evidence <span className={styles.count}>0</span></p> : null}
      </li>;
    })}</ul>
    {shown < matches.length ? <div className={styles.next}><Button type="button" variant="outline" onClick={() => setShown(shown + AT_ONCE)}>Show {Math.min(AT_ONCE, matches.length - shown)} more</Button><span>{shown} of {matches.length} shown</span></div> : null}
  </>;
}

/** What PRISM read from one document, by kind, each kind with its number. */
export function EvidenceList({ items }: { items: Evidence[] }) {
  return <div className={styles.kinds}>{kinds.map(([kind, label]) => {
    const found = items.filter((item) => item.kind === kind);
    return found.length ? <EvidenceKind key={kind} label={label} items={found} /> : null;
  })}</div>;
}

function EvidenceKind({ label, items }: { label: string; items: Evidence[] }) {
  const [all, setAll] = useState(false);
  return <section>
    <h4>{label} <span className={styles.count}>{items.length}</span></h4>
    <ul>{(all ? items : items.slice(0, FEW)).map(({ text, detail, page, on }, index) => {
      const about = [detail, on && formatDate(on), page && `Page ${page}`].filter(Boolean).join(" · ");
      return <li key={index}>{text}{about ? <small>{about}</small> : null}</li>;
    })}</ul>
    {items.length > FEW ? <button type="button" className={styles.all} aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${items.length}`}</button> : null}
  </section>;
}
