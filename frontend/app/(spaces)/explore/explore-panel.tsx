"use client";

import { ArrowLeft, ArrowUpRight, LocateFixed, MapPin, SendHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { formatDate, formatUsd, sourceUrl } from "@/app/workspace/monitoring/monitoring-data";
import { projectUrl } from "@/app/workspace/pixie/companion-navigation";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { useSavedProjects } from "@/app/workspace/use-saved-projects";
import { DateText, Pending, Tag } from "../shared/ui";
import styles from "../shared/spaces.module.css";
import { hasCoordinates, sourcesSchema, type MapAnswer, type MapEvidence, type MapLocation, type MapPackage, type MapProject, type MapSource } from "./explore-data";
import { useContract } from "../shared/contract";
import { timeUsed } from "./progress";
import { LocationContracts, LocationRecord, PackageRecord, ProjectRecord } from "./explore-records";

export function ProjectDetails({
  project, location, item, locations, packages, documents, onLocations, onPackages, onAsk, onProject, onBackToLocation, onPackage,
}: {
  project?: MapProject;
  location?: MapLocation;
  item?: MapPackage;
  locations: MapLocation[];
  packages: MapPackage[];
  documents: MapEvidence[];
  onLocations: () => void;
  onPackages: () => void;
  onAsk: () => void;
  onProject: () => void;
  onBackToLocation: () => void;
  onPackage: (id: string) => void;
}) {
  const saved = useSavedProjects();
  const [now] = useState(() => Date.now());
  if (item) return <div className="explorePanelBody">
    <Button type="button" variant="ghost" size="sm" className="exploreBack" onClick={onBackToLocation}>
      <ArrowLeft aria-hidden />{location ? "Back to contracts" : "Back to project"}
    </Button>
    <PackageRecord item={item} documents={documents} />
  </div>;

  if (location) return <div className="explorePanelBody">
    <header className="exploreSelection">
      <Button type="button" variant="ghost" size="sm" className="exploreBack" onClick={onProject}>
        <ArrowLeft aria-hidden /> Project overview
      </Button>
      <h2><MapPin size={20} aria-hidden />{location.name || "Unnamed location"}</h2>
      <p className={styles.muted}>{project?.name || location.project_id}</p>
      {hasCoordinates(location) && <p className={styles.muted}>
        {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}{location.is_approximate && " · Approximate"}
      </p>}
      {location.implementation_status && <p>{codeLabel(location.implementation_status)}</p>}
      <LocationRecord location={location} documents={documents} />
      <Button type="button" variant="outline" size="sm" className="exploreBack" onClick={onPackages}>
        Browse packages ({packages.length.toLocaleString()})
      </Button>
    </header>
    <LocationContracts location={location} onPackage={onPackage} packages={packages} />
  </div>;

  if (!project) return <div className="explorePanelBody">
    <h2>Selection details</h2>
    <p className={styles.muted}>Select a map pin to see the contracts linked to that place.</p>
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
      <ProjectRecord project={project} />
    </section>
    <section className="exploreDetailSection">
      <h3>Locations</h3>
      <p className={styles.muted}>{mapped} of {locations.length} mapped
        {locations.some(({ is_approximate }) => is_approximate) && " · Includes approximate locations"}</p>
      <Button type="button" variant="outline" size="sm" onClick={onLocations}><LocateFixed aria-hidden /> Browse locations</Button>
    </section>
    <section className="exploreDetailSection">
      <h3>Related procurement</h3>
      <p className={styles.muted}>{packages.length} packages · {project.packages.finished} finished · {project.packages.active} active</p>
      <Button type="button" variant="outline" size="sm" onClick={onPackages}>Browse packages</Button>
    </section>
    <section className="exploreDetailSection">
      <h3>Sources</h3>
      {url && <a className="exploreSourceLink" href={url} target="_blank" rel="noreferrer">World Bank project record <ArrowUpRight aria-hidden size={14} /></a>}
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
