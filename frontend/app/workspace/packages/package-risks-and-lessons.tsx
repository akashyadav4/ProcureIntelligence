import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpRight, ChevronDown, ChevronRight, FileText, X } from "lucide-react";
import type { ReactNode } from "react";
import { countryName, lifecycle, sourceUrl, stageFor } from "../monitoring/monitoring-data";
import { MonitoringState } from "../monitoring/monitoring-detail";
import type { useMonitoring } from "../monitoring/use-monitoring";

type EvidenceSource = { kind: string; ref: string; label: string; detail: string | null; url: string | null };
type Risk = {
  id: string;
  label: string;
  level: string;
  stage: string | null;
  basis: string;
  detail: string;
  cited: boolean;
  sources: EvidenceSource[];
};
type Lesson = {
  text: string;
  stage: string | null;
  why: string[];
  citation: {
    id: string;
    docType: string | null;
    title: string;
    section: string | null;
    quote?: string | null;
    url: string | null;
    projectId: string | null;
    projectName: string | null;
    countryCode: string | null;
  };
};
export type PackageEvidence = { packageId: string; risks: Risk[]; lessons: Lesson[]; caveats: string[] };

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isOptionalString(value: unknown) {
  return value == null || isString(value);
}

function isPackageEvidence(data: PackageEvidence | undefined, packageId: string) {
  return data?.packageId === packageId
    && Array.isArray(data.risks) && data.risks.every((risk) => risk
      && [risk.id, risk.label, risk.level, risk.basis, risk.detail].every(isString)
      && isOptionalString(risk.stage) && typeof risk.cited === "boolean"
      && Array.isArray(risk.sources) && risk.sources.every((source) => source
        && [source.kind, source.ref, source.label].every(isString)
        && [source.detail, source.url].every(isOptionalString)))
    && Array.isArray(data.lessons) && data.lessons.every((lesson) => lesson
      && isString(lesson.text) && isOptionalString(lesson.stage)
      && Array.isArray(lesson.why) && lesson.why.every(isString)
      && isString(lesson.citation?.id) && isString(lesson.citation.title)
      && [lesson.citation.docType, lesson.citation.section, lesson.citation.quote, lesson.citation.url,
        lesson.citation.projectId, lesson.citation.projectName, lesson.citation.countryCode].every(isOptionalString))
    && Array.isArray(data.caveats) && data.caveats.every(isString);
}

function evidenceStage(phase: string | null) {
  if (phase === "all") return "All stages";
  const stage = stageFor(phase);
  return stage ? lifecycle[stage].label : phase;
}

function CitationPanel({ label, title, description, children }: {
  label: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return <Dialog.Root>
    <Dialog.Trigger type="button" className="package-citation-chip" title={label}>
      <FileText size={14} aria-hidden="true" /><span>{label}</span><ChevronRight size={14} aria-hidden="true" />
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="ui-dialog-overlay" />
      <Dialog.Content className="package-citation-panel">
        <header className="package-citation-header">
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Description>{description}</Dialog.Description>
          <Dialog.Close className="package-citation-close" aria-label="Close evidence sidebar"><X size={20} aria-hidden="true" /></Dialog.Close>
        </header>
        <div className="package-citation-body" tabIndex={0}>{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function sourceLabel(source: EvidenceSource) {
  if (source.kind !== "indicator" || !source.ref.startsWith("IQ.CPA.")) return source.label;
  const year = source.detail?.match(/\((\d{4})\)\s*$/)?.[1];
  return year ? "World Bank CPIA · " + year : "World Bank CPIA";
}

const levelOrder = ["high", "medium", "low"];

function levelRank(level: string) {
  const rank = levelOrder.indexOf(level.toLowerCase());
  return rank === -1 ? levelOrder.length : rank;
}

function RiskList({ risks, caveats }: { risks: Risk[]; caveats: string[] }) {
  return <ul className="package-risk-list">
    {risks.map((risk) => {
      const { sources } = risk;
      const examplePackages = sources.every((source) => source.kind === "package");
      const label = sources.length === 1 ? sourceLabel(sources[0])
        : `${sources.length} ${examplePackages ? "example packages" : "evidence sources"}`;

      return <li key={risk.id} className="package-risk-item"><details className="package-disclosure">
        <summary className="package-risk-heading">
          <h3>{risk.label}</h3>
          <span className="package-risk-level" data-level={risk.level}>{risk.level}</span>
          <ChevronDown className="package-disclosure-icon" size={18} aria-hidden="true" />
        </summary>
        <div className="package-disclosure-body">
        <p className="package-evidence-meta">{[
          evidenceStage(risk.stage),
          risk.basis === "model" ? "Model estimate" : risk.basis === "statistic" ? "Historical statistic" : risk.basis,
        ].filter(Boolean).join(" · ")}</p>
        <p>{risk.detail}</p>
        {(sources.length > 0 || risk.basis === "model") && <div className="package-citation-actions">
          {sources.length > 0 && <CitationPanel label={label} title={risk.label} description={risk.detail}>
            <h3>{sources.length === 1 ? "Source" : examplePackages ? "Example packages" : "Evidence sources"}</h3>
            <ul className="package-citation-sources">
              {sources.map((source) => {
                const url = sourceUrl(source.url);
                return <li key={source.kind + source.ref}>
                  <p className="package-citation-meta"><span className="package-source-term">{source.kind}</span> · {source.ref}</p>
                  <h4>{source.label}</h4>
                  {source.detail && <p>{source.detail}</p>}
                  {url && <a href={url} target="_blank" rel="noreferrer" aria-label={`Open source for ${source.label}`}>
                    Open source <ArrowUpRight size={14} aria-hidden="true" />
                  </a>}
                </li>;
              })}
            </ul>
          </CitationPanel>}
          {risk.basis === "model" && <CitationPanel label="Model assumptions" title={risk.label} description="Model estimate">
            <h3>Model assumptions</h3>
            <p>{risk.detail}</p>
            {caveats.length > 0 && <>
              <h3>Package evidence notes</h3>
              <ul className="package-citation-notes">{caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}</ul>
            </>}
          </CitationPanel>}
        </div>}
        </div>
      </details></li>;
    })}
  </ul>;
}

export function PackageRisksAndLessons({ packageId, request, isSample }: {
  packageId: string;
  request: ReturnType<typeof useMonitoring<PackageEvidence>>;
  isSample?: boolean;
}) {
  const { data, error, retry } = request;
  const evidence = isPackageEvidence(data, packageId) ? data : undefined;

  if (!evidence) return <MonitoringState resource="risks and lessons" retry={retry}
    error={error ?? (data ? "The project API returned unreadable risks and lessons." : undefined)} />;

  // Highest level first (high, medium, low, then anything else); cited signals first within a level.
  const risks = evidence.risks.toSorted((a, b) => levelRank(a.level) - levelRank(b.level) || Number(b.cited) - Number(a.cited));

  return <div className="package-risk-evidence">
    <section aria-label="Risk signals">
      <h2>Risk signals</h2>
      {isSample && <p>Illustrative evidence for this sample package.</p>}
      {risks.length ? <RiskList risks={risks} caveats={evidence.caveats} /> : <p>No risk signals reported for this package.</p>}
    </section>

    <section aria-label="Lessons from past projects">
      <h2>Lessons from past projects</h2>
      {evidence.lessons.length ? <ul className="package-lesson-list">
        {evidence.lessons.map(({ text, stage, why, citation }) => {
          const url = sourceUrl(citation.url);
          const context = [countryName(citation.countryCode), citation.projectId, evidenceStage(stage)].filter(Boolean).join(" · ");
          return <li className="package-lesson-item" key={citation.id}><details className="package-disclosure">
            <summary className="package-risk-heading">
              <h3>{citation.title}</h3>
              {stage && <span className="package-risk-level">{evidenceStage(stage)}</span>}
              <ChevronDown className="package-disclosure-icon" size={18} aria-hidden="true" />
            </summary>
            <div className="package-disclosure-body">
            {context && <p className="package-evidence-meta">{context}</p>}
            <p>{text}</p>
            <div className="package-citation-actions">
              <CitationPanel label="Cited passage" title={citation.title}
                description={[citation.docType, citation.section].filter(Boolean).join(" · ") || "Source report"}>
                {context && <p className="package-citation-meta">{context}</p>}
                <h3>Cited passage</h3>
                <blockquote>{citation.quote?.trim() || text}</blockquote>
                {why.length > 0 && <>
                  <h3>Why this matched</h3>
                  <ul className="package-citation-notes">{why.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                </>}
                {url && <a href={url} target="_blank" rel="noreferrer" aria-label={`Open source report for ${citation.title}`}>
                  Open source report <ArrowUpRight size={14} aria-hidden="true" />
                </a>}
              </CitationPanel>
            </div>
            </div>
          </details></li>;
        })}
      </ul> : <p>No lessons reported for this package.</p>}
    </section>

    {evidence.caveats.length > 0 && <details className="monitoring-response package-evidence-caveats">
      <summary>How to interpret this evidence</summary>
      <ul>{evidence.caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}</ul>
    </details>}
  </div>;
}
