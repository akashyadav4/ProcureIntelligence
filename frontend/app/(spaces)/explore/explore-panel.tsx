"use client";

import { ArrowUpRight, LocateFixed, SendHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { formatDate, formatUsd, procurementMethod, sourceUrl } from "@/app/workspace/monitoring/monitoring-data";
import { projectUrl } from "@/app/workspace/pixie/companion-navigation";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { useSavedProjects } from "@/app/workspace/use-saved-projects";
import { DateText, Pending, Tag } from "../shared/ui";
import styles from "../shared/spaces.module.css";
import { hasCoordinates, packageName, sourcesSchema, type MapAnswer, type MapLocation, type MapPackage, type MapProject, type MapSource } from "./explore-data";
import { useContract } from "../shared/contract";
import { timeUsed } from "./progress";

export function ProjectDetails({ project, location, item, locations, packages, onLocations, onPackages, onAsk }: {
  project?: MapProject;
  location?: MapLocation;
  item?: MapPackage;
  locations: MapLocation[];
  packages: MapPackage[];
  onLocations: () => void;
  onPackages: () => void;
  onAsk: () => void;
}) {
  const saved = useSavedProjects();
  const [now] = useState(() => Date.now());
  if (!project) return <div className="explorePanelBody">
    <h2>Selection details</h2>
    <p className={styles.muted}>Select a marker or a result to inspect the project and its records.</p>
  </div>;

  const savedId = saved.get(project.projectId);
  const used = timeUsed(project.approvedOn, project.closingDate, now);
  const url = sourceUrl(project.projectUrl);
  const mapped = locations.filter(hasCoordinates).length;
  return <div className="explorePanelBody">
    <section className="exploreDetailSection">
      <h2>{project.name}</h2>
      <p className={styles.muted}>{project.projectId} · {project.country.name}{project.sector && " · " + codeLabel(project.sector)}</p>
      <dl className="exploreFacts">
        <div><dt>Status</dt><dd>{project.status}</dd></div>
        <div><dt>Commitment</dt><dd>{formatUsd(project.commitmentUsd)}</dd></div>
        <div><dt>Progress rating</dt><dd>{project.implementationStatus ?? "Not reported"}</dd></div>
        <div><dt>Reported on</dt><dd><DateText value={project.latestProgressOn} none="Not reported" /></dd></div>
      </dl>
      {used !== undefined && <div className="exploreTime">
        <label>Time used <strong>{used}%</strong><progress value={used} max={100} /></label>
        <p className={styles.muted}>{formatDate(project.approvedOn)} to {formatDate(project.closingDate)}</p>
      </div>}
    </section>
    <section className="exploreDetailSection">
      <h3>{location?.name || "Locations"}</h3>
      {location ? <>
        <p className={styles.muted}>{hasCoordinates(location)
          ? `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}${location.is_approximate ? " · Approximate" : ""}`
          : "Coordinates are not reported."}</p>
        {location.implementation_status && <p>{codeLabel(location.implementation_status)}</p>}
      </> : <p className={styles.muted}>{mapped} of {locations.length} mapped
        {locations.some(({ is_approximate }) => is_approximate) && " · Includes approximate locations"}</p>}
      <Button type="button" variant="outline" size="sm" onClick={onLocations}><LocateFixed aria-hidden /> Browse locations</Button>
    </section>
    <section className="exploreDetailSection">
      <h3>Related procurement</h3>
      {item && <>
        <p>{packageName(item)}</p>
        <dl className="exploreFacts">
          <div><dt>Status</dt><dd>{codeLabel(item.status ?? "unknown")}</dd></div>
          <div><dt>Method</dt><dd>{procurementMethod(item.method_code ?? null)}</dd></div>
          <div><dt>Awarded value</dt><dd>{formatUsd(item.contract_value_usd ?? null)}</dd></div>
        </dl>
      </>}
      <p className={styles.muted}>{packages.length} {location ? "linked to this location" : "in this selection"}</p>
      {!location && <p className={styles.muted}>{project.packages.finished} finished · {project.packages.active} active</p>}
      <Button type="button" variant="outline" size="sm" onClick={onPackages}>Browse packages</Button>
    </section>
    <section className="exploreDetailSection">
      <h3>Sources</h3>
      {url && <a className="exploreSourceLink" href={url} target="_blank" rel="noreferrer">World Bank project record <ArrowUpRight aria-hidden size={14} /></a>}
      {location && !!location.evidenceIds?.length && <p className={styles.muted}>Evidence IDs {location.evidenceIds.join(", ")}</p>}
      <div className={styles.row}>
        {savedId && <Link className="exploreSourceLink" href={projectUrl(savedId)}>Open project</Link>}
        <Button type="button" variant="outline" size="sm" onClick={onAsk}>Ask about this project</Button>
      </div>
    </section>
  </div>;
}

export function DataPanel({ attached, onAttach }: { attached: MapSource[]; onAttach: (source: MapSource) => void }) {
  const { data, error, retry } = useContract("geospatial/data", sourcesSchema);
  return <div className="explorePanelBody">
    <h2>Map data</h2>
    <p className={styles.muted}>Attach a source to a question for the Map agent.</p>
    {!data ? <Pending what="data sources" error={error} retry={retry} /> : <ul className="exploreSourceList">
      {data.sources.map((source) => {
        const added = attached.some(({ sourceId }) => sourceId === source.sourceId);
        return <li key={source.sourceId}>
          <h3>{source.title}</h3>
          <p className={styles.muted}>{source.description}</p>
          <p className={styles.muted}>{source.provider}{source.records != null && " · " + source.records.toLocaleString() + " records"}</p>
          <Button type="button" variant="outline" size="sm" disabled={added} onClick={() => onAttach(source)}>{added ? "Attached" : "Attach to question"}</Button>
        </li>;
      })}
    </ul>}
  </div>;
}

export type Exchange = { question: string; reply?: MapAnswer; error?: string; note?: string };

export function AgentPanel({ messages, question, attached, busy, onQuestion, onRemove, onSubmit }: {
  messages: Exchange[];
  question: string;
  attached: MapSource[];
  busy: boolean;
  onQuestion: (value: string) => void;
  onRemove: (id: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return <div className="explorePanelBody">
    <h2>Map agent</h2>
    <p className={styles.muted}>Ask about progress, disbursement, or procurement packages.</p>
    <div className="exploreMessages" role="log" aria-label="Map agent replies">
      {messages.map(({ question, reply, error, note }, index) => <div key={index} className="exploreDetailSection">
        <p className="exploreQuestion">{question}</p>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {reply && <>
          <p>{reply.answer}</p>
          {reply.clarification && <p>{reply.clarification}</p>}
          {note && <p className={styles.muted}>{note}</p>}
          {reply.limitations.map((limit, i) => <p key={i} className={styles.muted}>{limit}</p>)}
          {reply.documents.map(({ evidenceId, title, url }) => {
            const href = sourceUrl(url);
            return href ? <a key={evidenceId} href={href} className="exploreSourceLink" target="_blank" rel="noreferrer">{title || evidenceId}</a>
              : <p key={evidenceId} className={styles.muted}>{title || evidenceId}</p>;
          })}
        </>}
      </div>)}
      {busy && <p className={styles.muted} role="status">Checking map records…</p>}
    </div>
    <form className="exploreComposer" onSubmit={onSubmit}>
      {!!attached.length && <div className={styles.row}>
        {attached.map(({ sourceId, title }) => <Tag key={sourceId}>{title}<Button type="button" variant="ghost" size="icon-sm"
          aria-label={`Remove ${title}`} onClick={() => onRemove(sourceId)}><X aria-hidden /></Button></Tag>)}
      </div>}
      <label className={styles.field}><span>Question</span><textarea value={question} maxLength={1000}
        onChange={(event) => onQuestion(event.target.value)} placeholder="How much has been disbursed?" /></label>
      <Button type="submit" size="sm" disabled={busy || question.trim().length < 2}>Send <SendHorizontal aria-hidden /></Button>
    </form>
  </div>;
}
