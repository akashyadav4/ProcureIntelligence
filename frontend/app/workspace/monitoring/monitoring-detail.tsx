import { Button } from "@/components/ui/button";
import { formatDate, lifecycle, stageFor, type PackageRecord } from "./monitoring-data";

export function MonitoringState({ resource, error, retry }: { resource: string; error?: string; retry: () => void }) {
  if (!error) return <p className="workspace-note" role="status">Loading {resource}…</p>;

  return <div className="workspace-actions">
    <p className="workspace-error" role="alert">{error}</p>
    <Button type="button" variant="outline" onClick={retry}>Try again</Button>
  </div>;
}

export function ApiResponse({ data }: { data: object }) {
  return <details className="monitoring-response">
    <summary>Full API response</summary>
    <pre tabIndex={0} aria-label="Full API response">{JSON.stringify(data, null, 2)}</pre>
  </details>;
}

export function SourceValue({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <p>Not reported</p>;
  return typeof value === "object"
    ? <pre className="monitoring-source-value">{JSON.stringify(value, null, 2)}</pre>
    : <p>{String(value)}</p>;
}

export function PackageMonitoringTimeline({ record }: { record: PackageRecord }) {
  const forecast = record.forecast;
  return <>
    <h2 className="sr-only">Procurement timeline</h2>
    <ol className="package-milestones">
      {([
        ["Tender start", record.tenderStart], ["Award date", record.awardDate],
        ["Latest notice", record.lastNotice], ["Contract end", record.contractEnd],
      ] as const).map(([label, date]) =>
        <li key={label} data-scheduled={!!date}><span>{label}</span><span>{formatDate(date)}</span></li>
      )}
    </ol>
    <section className="package-monitoring-section">
      <h3>Notices</h3>
      {record.notices.length ? <ul className="package-evidence-list">
        {record.notices.map((notice, index) => <li key={notice.noticeId + "-" + index}>
          <strong>{notice.type} · {notice.noticeId}</strong>
          <span>Notice date {formatDate(notice.date)} · Version {notice.version ?? "not reported"}</span>
          {notice.awardDate && <span>Award date {formatDate(notice.awardDate)}</span>}
        </li>)}
      </ul> : <p>No notices reported.</p>}
    </section>
    <section className="package-monitoring-section">
      <h3>Forecast</h3>
      {forecast ? <>
        <p>As of {formatDate(forecast.asOf)}{forecast.contractEnd && " · Contract end " + formatDate(forecast.contractEnd)}</p>
        {forecast.stages.length ? <ul className="package-evidence-list">
          {forecast.stages.map((item, index) => {
            const stage = stageFor(item.stage);
            return <li key={item.stage + "-" + index}>
              <strong>{stage ? lifecycle[stage].label : item.stage}</strong>
              <span>{formatDate(item.start)} to {formatDate(item.end)}</span>
              <span>{item.status}{item.durationDays != null && " · " + item.durationDays + " days"}{item.basis && " · " + item.basis}</span>
            </li>;
          })}
        </ul> : <p>No forecast milestones reported.</p>}
        {!!forecast.warnings.length && <><h4>Forecast warnings</h4><SourceValue value={forecast.warnings} /></>}
        {!!forecast.caveats.length && <><h4>Forecast caveats</h4><SourceValue value={forecast.caveats} /></>}
      </> : <p>No forecast reported.</p>}
    </section>
  </>;
}
