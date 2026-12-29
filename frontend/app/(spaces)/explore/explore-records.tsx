"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { countryName, formatUsd, procurementMethod, sourceUrl } from "@/app/workspace/monitoring/monitoring-data";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { useContract } from "../shared/contract";
import { DateText, Pending, Tag } from "../shared/ui";
import styles from "../shared/spaces.module.css";
import { contractsSchema, locationContractsPath, packageName, type MapEvidence, type MapLocation, type MapPackage, type MapProject } from "./explore-data";

const yesNo = (value?: boolean | null) => value == null ? null : value ? "Yes" : "No";
const label = (value?: string | null) => value ? codeLabel(value) : null;
const date = (value?: string | null) => <DateText value={value} none="Not reported" />;

function RecordFacts({ fields }: { fields: [string, ReactNode][] }) {
  return <dl className="exploreFacts">{fields.map(([name, value]) =>
    <div key={name}><dt>{name}</dt><dd>{value ?? "Not reported"}</dd></div>)}</dl>;
}

function RecordIds({ name, ids }: { name: string; ids?: string[] }) {
  if (!ids?.length) return null;
  return <details className="exploreDisclosure">
    <summary>{name} ({ids.length.toLocaleString()})</summary>
    <ul>{ids.map((id) => <li key={id}>{id}</li>)}</ul>
  </details>;
}

export function EvidenceLinks({ ids, documents }: { ids: string[]; documents: MapEvidence[] }) {
  if (!ids.length) return null;
  return <ul className="exploreEvidence">{ids.map((id) => {
    const document = documents.find(({ evidenceId }) => evidenceId === id);
    const url = sourceUrl(document?.url);
    const title = document?.title || `Evidence ${id}`;
    return <li key={id}>
      {url ? <a className="exploreSourceLink" href={url} target="_blank" rel="noreferrer">{title}</a> : <p>{title}</p>}
      <p className={styles.muted}>{[id, document?.type, document?.publishedOn, document?.basis].filter(Boolean).join(" · ")}</p>
    </li>;
  })}</ul>;
}

export function ProjectRecord({ project }: { project: MapProject }) {
  return <details className="exploreDisclosure">
    <summary>Project record</summary>
    <RecordFacts fields={[
      ["Region", project.country.region], ["Country code", project.country.code],
      ["Lending instrument", project.lendingInstrument], ["Open as of today", yesNo(project.openToday)],
      ["Mapped", yesNo(project.mapped)], ["Tracked", yesNo(project.tracked)],
      ["Packages replaced", project.packages.replaced], ["Stale packages", project.packages.stale],
    ]} />
    <h4>Implementing agencies</h4>
    <p>{project.implementingAgency || "Not reported"}</p>
    <h4>Team leads</h4>
    <p>{project.teamLeads?.join(", ") || "Not reported"}</p>
    {project.themes?.length ? <>
      <h4>Themes</h4>
      <ul>{project.themes.map(({ name, level, sharePercent }) =>
        <li key={name}>{name}{level != null && ` · Level ${level}`}{sharePercent != null && ` · ${sharePercent}%`}</li>)}</ul>
    </> : null}
    <RecordIds name="Location IDs" ids={project.locationIds} />
  </details>;
}

export function LocationRecord({ location, documents }: { location: MapLocation; documents: MapEvidence[] }) {
  return <details className="exploreDisclosure">
    <summary>Location record</summary>
    <RecordFacts fields={[
      ["Country", countryName(location.country_code ?? null)], ["Country code", location.country_code],
      ["Location type", label(location.type)], ["Recorded precision", label(location.precision)],
      ["Mapped", yesNo(location.mapped)], ["Approximate", yesNo(location.is_approximate)],
      ["Location ID", location.location_id], ["Project ID", location.project_id],
    ]} />
    <RecordIds name="Linked package IDs" ids={location.packageIds} />
    <EvidenceLinks ids={location.evidenceIds ?? []} documents={documents} />
  </details>;
}

export function PackageRecord({ item, documents }: { item: MapPackage; documents: MapEvidence[] }) {
  const url = sourceUrl(item.url);
  return <>
    <h2>{packageName(item)}</h2>
    <p className={styles.muted}>{item.reference || item.package_id}{item.category && ` · ${item.category}`}</p>
    <RecordFacts fields={[
      ["Status", label(item.status)], ["Method", procurementMethod(item.method_code ?? null)],
      ["Awarded value", formatUsd(item.contract_value_usd ?? null)], ["Estimated value", formatUsd(item.estimated_usd ?? null)],
    ]} />
    {url && <a className="exploreSourceLink" href={url} target="_blank" rel="noreferrer">Open procurement record</a>}
    <details className="exploreDisclosure" open>
      <summary>Procurement details</summary>
      <RecordFacts fields={[
        ["Agency", item.agency], ["Component", item.component], ["Owner", item.owner], ["Duration in days", item.duration_days],
        ["Market approach", label(item.market_approach)], ["Review type", label(item.review_type)],
        ["First notice", date(item.first_notice_on)], ["Deadline", date(item.deadline_on)],
        ["Signed on", date(item.signed_on)], ["Plan publication", date(item.plan_published_on)],
        ["Plan reference", item.plan_ref], ["Plan status", label(item.plan_status)],
        ["Notices", item.notice_count], ["Contracts", item.contract_count], ["Mapped", yesNo(item.mapped)],
        ["Evidence page", item.evidence_page], ["Project ID", item.project_id], ["Package ID", item.package_id],
      ]} />
      <EvidenceLinks ids={item.evidence_id ? [item.evidence_id] : []} documents={documents} />
      <RecordIds name="Contract IDs" ids={item.contractIds} />
      <RecordIds name="Warning IDs" ids={item.warningIds} />
      <RecordIds name="Location IDs" ids={item.locationIds} />
    </details>
  </>;
}

export function LocationContracts({ location, onPackage, packages }: {
  location: MapLocation;
  onPackage: (id: string) => void;
  packages: MapPackage[];
}) {
  const [offset, setOffset] = useState(0);
  const path = locationContractsPath(location, offset);
  const { data, error, retry } = useContract(path, contractsSchema);
  const available = new Set(packages.map(({ package_id }) => package_id));
  return <section className="exploreDetailSection" aria-label="Contracts at this location">
    <div className="exploreGroupHead">
      <h3>Contracts</h3>
      {data && <Tag>{data.total.toLocaleString()} {data.total === 1 ? "contract" : "contracts"}</Tag>}
    </div>
    {!path ? <p className={styles.muted}>This location has no name for a contract search.</p>
      : !data ? <Pending what="contracts" error={error} retry={retry} />
      : !data.total ? <p className={styles.muted}>The API found no contracts for this place.</p>
      : <>
        <ul className="exploreContracts">
          {data.items.map((contract) => {
            const packageId = contract.package_id;
            return <li key={contract.contract_id}>
            <details className="exploreContract">
              <summary>
                <span className="exploreContractTitle">{contract.description?.trim() || contract.contract_id}</span>
                <ChevronDown size={16} aria-hidden />
                <span className="exploreContractMeta">{contract.supplier_name || "Supplier not reported"}</span>
                <strong>{formatUsd(contract.amount_usd ?? null)}</strong>
              </summary>
              <RecordFacts fields={[
                ["Signed on", date(contract.signed_on)], ["Category", contract.category],
                ["Method", procurementMethod(contract.method_code ?? null)], ["Supplier country", countryName(contract.supplier_country_code ?? null)],
                ["Supplier ID", contract.organisation_id], ["Supplier count", contract.supplier_count],
                ["Individual supplier", yesNo(contract.is_individual)], ["Mapped contract", yesNo(contract.mapped)],
                ["Contract ID", contract.contract_id], ["Project ID", contract.project_id],
              ]} />
              {packageId && (available.has(packageId) ? <button className="exploreResultLink explorePackageLink" type="button"
                onClick={() => onPackage(packageId)}>{packageId}</button> : <p className={styles.muted}>{packageId}</p>)}
            </details>
          </li>;
          })}
        </ul>
        {(data.offset > 0 || data.nextOffset != null) && <div className="exploreGroupHead">
          <Button type="button" size="sm" variant="outline" disabled={!data.offset}
            onClick={() => setOffset(Math.max(0, data.offset - data.limit))}>Previous</Button>
          <span className={styles.muted}>{data.offset + 1}–{data.offset + data.items.length} of {data.total}</span>
          <Button type="button" size="sm" variant="outline" disabled={data.nextOffset == null}
            onClick={() => { if (data.nextOffset != null) setOffset(data.nextOffset); }}>Next</Button>
        </div>}
        {data.mapped > 0 && <p className={styles.muted}>{data.mapped} mapped contract records</p>}
        {data.documents?.length ? <EvidenceLinks ids={data.documents.map(({ evidenceId }) => evidenceId)} documents={data.documents} /> : null}
      </>}
  </section>;
}
