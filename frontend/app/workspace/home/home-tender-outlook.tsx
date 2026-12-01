import Link from "next/link";

export function HomeTenderOutlook({ weeks, trackedCount, missing, pending, unavailable, selectedWeek, onSelect }: {
  weeks: { start: number; label: string; rows: unknown[]; open: number }[];
  trackedCount: number;
  missing: { name: string; projectName: string; href: string }[];
  pending: boolean;
  unavailable: number;
  selectedWeek: number | undefined;
  onSelect: (start: number) => void;
}) {
  const peak = Math.max(1, ...weeks.map(({ rows }) => rows.length));
  const hasScheduledMilestones = weeks.some(({ rows }) => rows.length > 0);

  return (
    <section className="workspace-home-section workspace-tender-outlook" aria-labelledby="home-tender-outlook">
      <h2 id="home-tender-outlook">My tracked milestones</h2>
      {trackedCount > 0 ? <>
        <div className="workspace-tender-key">
          <p>This week and the next three</p>
          <ul aria-label="Chart key">
            <li><span aria-hidden="true" />Planned milestones</li>
            <li><span aria-hidden="true" />Known open Next Steps</li>
          </ul>
        </div>
        {hasScheduledMilestones && <ul className="workspace-tender-weeks" aria-label="Planned milestones by week">
          {weeks.map(({ start, label, rows, open }) => (
            <li key={start}>
              <button type="button" aria-pressed={selectedWeek === start} aria-controls="home-date-results"
                aria-label={`${label}, ${rows.length} planned, ${open} with known open Next Steps`}
                onClick={() => onSelect(start)}>
                <span className="workspace-tender-count" aria-hidden="true">{rows.length}</span>
                <span className="workspace-tender-plot" aria-hidden="true">
                  {rows.length > 0 && <span className="workspace-tender-bar" style={{ height: `${rows.length / peak * 100}%` }}>
                    {open > 0 && <span style={{ height: `${open / rows.length * 100}%` }} />}
                  </span>}
                </span>
                <span className="workspace-tender-week" aria-hidden="true">{label}</span>
                <span className="workspace-tender-open" aria-hidden="true">{open} with open items</span>
              </button>
            </li>
          ))}
        </ul>}
        <div className="workspace-tender-notes">
          {pending && <p role="status">Checking planned dates for tracked packages…</p>}
          {!pending && !hasScheduledMilestones && <p>No planned milestones on record for these weeks.</p>}
          {unavailable > 0 && <p>Planned dates could not be checked for {unavailable} tracked {unavailable === 1 ? "package" : "packages"}.</p>}
          {missing.length > 0 && <details>
            <summary>{missing.length} tracked {missing.length === 1 ? "package needs" : "packages need"} a planned date</summary>
            <ul>{missing.map(({ name, projectName, href }) => <li key={href}>
              <Link href={href}>{name}</Link><span> · {projectName}</span>
            </li>)}</ul>
          </details>}
        </div>
      </> : <p className="workspace-tender-notes">Select <strong>+</strong> on a package page to see its planned milestones here.</p>}
    </section>
  );
}
