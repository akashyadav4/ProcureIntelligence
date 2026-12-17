import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { countryName, formatUsd, procurementMethod, type ComparablePackage } from "../monitoring/monitoring-data";

function isComparable(record: ComparablePackage) {
  return record && typeof record.packageId === "string" && typeof record.projectId === "string"
    && [record.projectName, record.countryCode, record.description, record.method, record.reason]
      .every((field) => field == null || typeof field === "string")
    && (record.tenderToAwardDays == null || Number.isSafeInteger(record.tenderToAwardDays))
    && (record.valueUsd == null || Number.isFinite(record.valueUsd))
    && (record.rebid == null || typeof record.rebid === "boolean")
    && Array.isArray(record.reasons) && record.reasons.every((reason) => typeof reason === "string");
}

function usableDuration(value: number | null): value is number {
  return value != null && value >= 0;
}

export function summarizeComparables(comparables: ComparablePackage[] | undefined) {
  if (!Array.isArray(comparables) || !comparables.every(isComparable)) return undefined;
  return {
    total: comparables.length,
    durations: comparables.map(({ tenderToAwardDays }) => tenderToAwardDays).filter(usableDuration),
  };
}

function daysLabel(days: number) {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

export function PackageComparables({ comparables }: { comparables: ComparablePackage[] }) {
  const summary = summarizeComparables(comparables);
  if (!summary) return <p role="alert">The package API returned an unreadable list of comparable packages.</p>;
  if (!summary.total) return <p>No comparable packages reported for this package.</p>;

  const durations = summary.durations.sort((a, b) => a - b);
  const median = durations.length
    ? (durations[Math.floor((durations.length - 1) / 2)] + durations[Math.floor(durations.length / 2)]) / 2
    : null;

  return <div className="package-comparables">
    <dl className="package-comparable-summary">
      <div><dt>Matching packages</dt><dd>{comparables.length}</dd></div>
      <div>
        <dt>Median tender to award</dt>
        <dd>
          {median == null ? "Not reported" : daysLabel(median)}
          {median != null && <small>Based on {durations.length} of {comparables.length} matches</small>}
        </dd>
      </div>
    </dl>

    <ul className="package-comparable-list">
      {comparables.map((record) => {
        const method = procurementMethod(record.method);
        const reasons = record.reasons.join(" · ") || record.reason;
        const project = [record.projectName, countryName(record.countryCode)].filter(Boolean).join(" · ");
        return <li key={record.packageId} className="package-comparable-item">
          <div className="package-comparable-identity">
            <h3>
              {/* The whole card opens the package; its project is added to the workspace if needed. */}
              <Link className="package-comparable-link" href={`/workspace?source=${encodeURIComponent(record.projectId)}&package=${encodeURIComponent(record.packageId)}`}>
                {record.description?.trim() || record.packageId}
              </Link>
            </h3>
            {project && <p>{project}</p>}
            <p className="package-comparable-id">{record.packageId}</p>
          </div>
          <dl className="package-comparable-values">
            <div>
              <dt>Tender to award</dt>
              <dd>{usableDuration(record.tenderToAwardDays) ? daysLabel(record.tenderToAwardDays) : "Not available"}</dd>
            </div>
            <div><dt>Reported value</dt><dd>{formatUsd(record.valueUsd)}</dd></div>
          </dl>
          <div className="package-comparable-context">
            <p>{[method, record.method && record.method !== method && record.method,
              record.rebid == null ? "Re-tender status not reported" : record.rebid ? "Re-tendered" : "No re-tender recorded",
            ].filter(Boolean).join(" · ")}</p>
            {reasons && <p><strong>Why it matches</strong> · {reasons}</p>}
          </div>
          <span className="package-comparable-open" aria-hidden="true">Open package <ArrowRight size={15} /></span>
        </li>;
      })}
    </ul>
  </div>;
}
