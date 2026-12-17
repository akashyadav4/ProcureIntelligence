import { ArrowUpRight, ChevronDown, Pencil } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { sourceUrl } from "../monitoring/monitoring-data";
import { MonitoringState } from "../monitoring/monitoring-detail";
import { packageNextStepCounts, planFieldLabel, readPackageActions, type PackageActions, type PackageFinding } from "./package-review-data";
import type { useMonitoring } from "../monitoring/use-monitoring";

function EvidenceSources({ ids, sources }: { ids: string[]; sources: PackageActions["sources"] }) {
  return sources.filter(({ id }) => ids.includes(id)).map((source) => {
    const url = sourceUrl(source.url);
    return <div key={source.id}>
      <dt>{url ? <a href={url} target="_blank" rel="noreferrer">{source.location} <ArrowUpRight size={13} aria-hidden="true" /></a> : source.location}</dt>
      <dd>{source.evidence}</dd>
    </div>;
  });
}

function FindingEvidence({ finding, sources, verify }: {
  finding: PackageFinding;
  sources: PackageActions["sources"];
  verify: boolean;
}) {
  return <dl className="package-step-evidence">
    {!verify && <div><dt>Risk to consider</dt><dd>{finding.risk}</dd></div>}
    <div><dt>{verify ? "What needs verification" : "Package evidence"}</dt><dd>{finding.reason}</dd></div>
    <div><dt>Lesson from a similar package</dt><dd>{finding.lesson}</dd></div>
    <div><dt>Why the packages match</dt><dd>{finding.similarity}</dd></div>
    <EvidenceSources ids={[...finding.package_source_ids, ...finding.past_source_ids]} sources={sources} />
  </dl>;
}

export function PackageStepCounts({ attentionCount, verifyCount }: {
  attentionCount: number;
  verifyCount: number;
}) {
  const attentionLabel = attentionCount === 1 ? "1 item needs attention" : `${attentionCount} items need attention`;
  const verifyLabel = verifyCount === 1 ? "1 lesson to verify" : `${verifyCount} lessons to verify`;
  return (
    <span className="package-steps-counts">
      {attentionCount > 0 && <span className="package-step-count" title={attentionLabel}>
        <span aria-hidden="true">{attentionCount}</span><span className="sr-only">{attentionLabel}</span>
      </span>}
      {verifyCount > 0 && <span className="package-step-count package-step-count-verify" title={verifyLabel}>
        <span aria-hidden="true">{verifyCount}</span><span className="sr-only">{verifyLabel}</span>
      </span>}
    </span>
  );
}

export function PackageNextSteps({ packageId, draft, missingFields, request, isSample, onEdit, editor, onViewLessons }: {
  packageId: string;
  draft: boolean;
  missingFields: string[];
  request?: ReturnType<typeof useMonitoring<PackageActions>>;
  isSample?: boolean;
  onEdit?: () => void;
  editor?: ReactNode;
  onViewLessons: () => void;
}) {
  const checked = readPackageActions(packageId, request?.data);
  const review = checked?.review;
  const unavailableFields = review?.unavailable_fields ?? [];
  const findings = new Map(review?.findings.map((finding) => [finding.id, finding]));
  const { actions = [], toVerify = [] } = checked ?? {};
  const { gaps, attentionCount, verifyCount } = packageNextStepCounts(missingFields, checked?.summary);
  const checksReady = !!review || (!request && draft);

  return (
    <div className="package-next-steps">
      <h2 className="package-steps-title sr-only">Next Steps</h2>
      {isSample && review && <p className="package-step-sample">Illustrative recommendations for this sample package.</p>}
      {editor && <div className="package-step-editor">{editor}</div>}
      <section className="package-steps-section" aria-label="Missing details">
        <header className="package-steps-section-heading">
          <h3>Missing details</h3>
          {gaps.length > 0 && <PackageStepCounts attentionCount={gaps.length} verifyCount={0} />}
        </header>
        {checksReady && gaps.length === 0 && unavailableFields.length === 0 && <p>No missing details found.</p>}
        {unavailableFields.length > 0 && <p>Some plan fields could not be checked.</p>}
        <ul className="package-step-list">
        {gaps.map((field) => <li key={field}>
          <details className="package-step-row">
            <summary>
              <span className="package-step-row-title">Add {field.toLowerCase()}</span>
              <span className="package-step-status" title="Missing detail"><span className="sr-only">Missing detail</span></span>
              <ChevronDown size={17} aria-hidden="true" />
            </summary>
            <div className="package-step-row-body">
              {onEdit && missingFields.includes(field) && !editor ? <Button type="button" variant="outline" onClick={onEdit}><Pencil aria-hidden="true" /> Edit package</Button>
                : <p>Add this field to the package in the procurement plan.</p>}
              <dl className="package-step-evidence">
                <EvidenceSources ids={review?.missing_fields.find((entry) => planFieldLabel(entry.field) === field)?.source_ids ?? []} sources={review?.sources ?? []} />
              </dl>
            </div>
          </details>
        </li>)}
        {unavailableFields.map(({ field, reason, source_ids }) => <li key={field}>
          <details className="package-step-row">
            <summary><span className="package-step-row-title">{planFieldLabel(field)}</span><ChevronDown size={17} aria-hidden="true" /></summary>
            <div className="package-step-row-body">
              <p>{reason}</p>
              <dl className="package-step-evidence"><EvidenceSources ids={source_ids ?? []} sources={review?.sources ?? []} /></dl>
            </div>
          </details>
        </li>)}
        </ul>
      </section>
      <section className="package-steps-section" aria-label="Suggested actions">
        <header className="package-steps-section-heading">
          <h3>Suggested actions</h3>
          {actions.length + verifyCount > 0 && <PackageStepCounts attentionCount={actions.length} verifyCount={verifyCount} />}
        </header>
        {checksReady && actions.length + toVerify.length === 0 && <p>No suggested actions found in the available evidence.</p>}
        <ul className="package-step-list">
        {actions.map((action) => {
          const finding = findings.get(action.finding_id);
          return <li key={`action:${action.finding_id}:${action.title}`}>
            <details className="package-step-row">
              <summary>
                <span className="package-step-row-title">{action.title}</span>
                <span className="package-step-status" title="Recommended action"><span className="sr-only">Recommended action</span></span>
                <ChevronDown size={17} aria-hidden="true" />
              </summary>
              <div className="package-step-row-body">
                <p>{action.instruction}</p>
                {finding && <FindingEvidence finding={finding} sources={review?.sources ?? []} verify={false} />}
              </div>
            </details>
          </li>;
        })}
        {toVerify.map((finding) => <li key={`verify:${finding.id}`}>
          <details className="package-step-row">
            <summary>
              <span className="package-step-row-title">{finding.risk}</span>
              <span className="package-step-status package-step-status-verify" title="Verify relevance"><span className="sr-only">Verify relevance</span></span>
              <ChevronDown size={17} aria-hidden="true" />
            </summary>
            <div className="package-step-row-body">
              <FindingEvidence finding={finding} sources={review?.sources ?? []} verify />
            </div>
          </details>
        </li>)}
        </ul>
      </section>
      {request && !review && <MonitoringState resource="next steps" retry={request.retry}
        error={request.error ?? (request.data ? "Could not read the next steps for this package." : undefined)} />}
      {checksReady && unavailableFields.length === 0 && attentionCount === 0 && verifyCount === 0 && <p>No next steps found in the available evidence.</p>}
      {!request && !review && <p>Risk and lesson checks are unavailable for this package. <button type="button" className="package-step-lessons-link" onClick={onViewLessons}>View risks and lessons</button></p>}
    </div>
  );
}
