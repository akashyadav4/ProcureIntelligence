"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDate } from "../monitoring/monitoring-data";
import { MonitoringState } from "../monitoring/monitoring-detail";
import { useMonitoring } from "../monitoring/use-monitoring";
import { activityLabels, packageMapSchema, type MapActivity, type MapSelection, type MapSnapshot } from "./package-map-data";

const MapCanvas = dynamic(() => import("./package-map-canvas"), {
  ssr: false,
  loading: () => <div className="package-map-canvas package-map-placeholder" role="status">Loading map…</div>,
});

const dayMs = 86_400_000;
const stageLabels: Record<string, string> = {
  planning: "Planning", bidding: "Tendering", awarded: "Awarded",
  contract: "Contract", completed: "Completed", cancelled: "Cancelled",
};
const satelliteMessages: Record<string, string> = {
  no_mapped_locations: "This package has no mapped locations for imagery.",
  no_mapped_sites: "This package has no mapped locations for imagery.",
  no_usable_scene: "No usable satellite imagery for this date.",
  provider_unavailable: "Satellite imagery is temporarily unavailable.",
};

function readSnapshot(data: unknown, id: string, date?: string) {
  const { data: snapshot } = packageMapSchema.safeParse(data);
  if (snapshot?.packageId === id && (!date || snapshot.asOf === date)) return snapshot;
}

function Activity({ activity }: { activity: MapActivity }) {
  const { plannedStartOn, plannedEndOn, actualStartOn, actualEndOn, progress } = activity;
  const dateRange = (start: string | null | undefined, end: string | null | undefined) =>
    [start, end].map((date) => date ? formatDate(date) : "—").join(" to ");
  return <li className="package-map-activity">
    <strong>{activity.name}</strong>
    <span className="package-map-key" data-status={activity.status}>{activityLabels[activity.status]}</span>
    {activity.statusOn && <span>Status since {formatDate(activity.statusOn)}</span>}
    {(plannedStartOn || plannedEndOn) && <span>Planned · {dateRange(plannedStartOn, plannedEndOn)}</span>}
    {(actualStartOn || actualEndOn) && <span>Actual · {dateRange(actualStartOn, actualEndOn)}</span>}
    {progress && <span>Progress · {progress.unit === "percent"
      ? `${progress.completed}%` : `${progress.completed}${progress.total != null ? " of " + progress.total : ""} ${progress.unit}`}
      {progress.reportedOn ? " · " + formatDate(progress.reportedOn) : ""}</span>}
  </li>;
}

function MapDetails({ snapshot, selection, onSelect }: {
  snapshot: MapSnapshot;
  selection: MapSelection | undefined;
  onSelect: (selection: MapSelection | undefined) => void;
}) {
  const { sites: { features }, activities, sources } = snapshot;
  const site = selection?.kind === "site" ? features.find((item) => item.id === selection.id) : undefined;
  const activity = selection?.kind === "activity" ? activities.find((item) => item.id === selection.id) : undefined;
  const visible = activity ? [activity] : site ? activities.filter((item) => item.siteIds.includes(site.id)) : activities;
  const sourceIds = new Set([
    ...(site?.properties.sourceIds ?? snapshot.stage.sourceIds),
    ...visible.flatMap((item) => [...item.sourceIds, ...(item.progress?.sourceIds ?? [])]),
  ]);
  const evidence = sources.filter((item) => sourceIds.has(item.id));
  return <aside className="package-map-details" aria-label="Map details">
    {features.length > 0 && <label className="package-map-sites">Site
      <select value={site?.id ?? ""} onChange={(event) => onSelect(event.target.value ? { kind: "site", id: event.target.value } : undefined)}>
        <option value="">All sites</option>
        {features.map(({ id, properties }) => <option key={id} value={id}>
          {properties.name}{properties.precision === "country" ? " · Country context" : ""}
        </option>)}
      </select>
    </label>}
    {site?.properties.precision === "country" && <p>Country context from the capital city. The package site is unknown.</p>}
    {site?.properties.precision === "approximate" && <p>The site location is approximate.</p>}
    <div className="package-map-panel-heading">
      <h3>{activity ? "Selected activity" : "Activities"}</h3>
      {activity && <Button type="button" variant="outline" onClick={() => onSelect(undefined)}>Show all</Button>}
    </div>
    {visible.length ? <ul>{visible.map((item) => <Activity key={item.id} activity={item} />)}</ul>
      : <p>{site ? "No activities linked to this location." : "No activities reported for this date."}</p>}
    {evidence.length > 0 && <details className="package-map-sources">
      <summary>Sources</summary>
      <ul>{evidence.map(({ id, label, url }) => <li key={id}>{url && /^https?:\/\//i.test(url)
        ? <a href={url} target="_blank" rel="noreferrer">{label}</a> : label}</li>)}</ul>
    </details>}
  </aside>;
}

export function PackageMap({ packageId }: { packageId: string }) {
  const [date, setDate] = useState("");
  const [requestedDate, setRequestedDate] = useState("");
  const [showSatellite, setShowSatellite] = useState(false);
  const [selection, setSelection] = useState<MapSelection>();
  const endpoint = /^P\d{6}\/[^\x00-\x1f\x7f]+$/.test(packageId) ? "/map?" + new URLSearchParams({ id: packageId }) : null;
  const latest = useMonitoring<MapSnapshot>(endpoint);
  const historical = useMonitoring<MapSnapshot>(endpoint && date && requestedDate === date
    ? endpoint + "&asOf=" + requestedDate : null);
  const current = useMemo(() => readSnapshot(latest.data, packageId), [latest.data, packageId]);
  const archived = useMemo(() => readSnapshot(historical.data, packageId, date), [historical.data, packageId, date]);
  const snapshot = date ? archived : current;
  const satelliteRequest = useMonitoring<MapSnapshot>(endpoint && showSatellite && snapshot
    ? endpoint + "&asOf=" + snapshot.asOf + "&includeSatellite=true" : null);
  const imagery = useMemo(() => snapshot && readSnapshot(satelliteRequest.data, packageId, snapshot.asOf)?.layers.satellite,
    [satelliteRequest.data, packageId, snapshot]);
  const satellite = showSatellite && imagery?.status === "available" ? imagery.layer : null;

  useEffect(() => {
    if (!date) return;
    const timeout = window.setTimeout(() => setRequestedDate(date), 180);
    return () => window.clearTimeout(timeout);
  }, [date]);

  if (!endpoint) return <section className="package-map"><h2 className="sr-only">Package map</h2><p>No mapped locations for this package.</p></section>;
  if (!current) return <section className="package-map"><h2 className="sr-only">Package map</h2>
    <MonitoringState resource="package map" retry={latest.retry} error={latest.error ?? (latest.data && "Could not read the map for this package.")} />
  </section>;

  const { startDate, endDate } = current.timeline;
  const selectedDate = date || current.asOf;
  const hasHistory = startDate != null && startDate < endDate;
  const siteFeatures = snapshot?.sites.features ?? [];
  const hasSites = siteFeatures.some(({ properties }) => properties.precision !== "country")
    || snapshot?.activities.some((item) => item.geometry);
  const canMap = siteFeatures.length > 0 || hasSites;
  const request = date ? historical : latest;
  const needsStreet = snapshot?.layers.baseMap.tileUrlTemplate.includes("://tile.openstreetmap.org/");
  return <section className="package-map" aria-label="Package map">
    <div className="package-map-toolbar">
      <div>
        <h2 className="sr-only">Package map</h2>
        <p><time dateTime={selectedDate}>{formatDate(selectedDate)}</time>
          {snapshot ? " · " + (stageLabels[snapshot.stage.code] ?? "Stage unknown") : ""}</p>
      </div>
      <label className="package-map-switch">
        <input type="checkbox" checked={showSatellite} onChange={(event) => setShowSatellite(event.target.checked)} />
        Satellite imagery
      </label>
    </div>
    {showSatellite && snapshot && <p className="package-map-notice" role="status">{satellite
      ? "Image captured " + formatDate(satellite.capturedOn)
      : satelliteRequest.error || satelliteRequest.data && !imagery ? "Could not load satellite imagery."
      : imagery?.status === "unavailable" ? satelliteMessages[imagery.reason ?? ""] ?? "Satellite imagery unavailable."
      : "Checking satellite imagery…"}</p>}
    {snapshot?.snapshotStatus === "partial" && <p className="package-map-notice">Some package records are unavailable for this date.</p>}
    {snapshot?.snapshotStatus === "unavailable" && <p className="package-map-notice">No package history for this date.</p>}
    <div className="package-map-layout">
      <div className="package-map-frame">
        {!snapshot ? <div className="package-map-placeholder">
          <MonitoringState resource="map for the selected date" retry={request.retry}
            error={request.error ?? (request.data && "Could not read the map for the selected date.")} />
        </div> : canMap ? <>
          <MapCanvas snapshot={snapshot} satellite={satellite} onSelect={setSelection} />
          <div className="package-map-attribution">
            {needsStreet ? <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              {snapshot.layers.baseMap.attribution}</a> : snapshot.layers.baseMap.attribution}
            {satellite && " · " + satellite.attribution}
          </div>
          {!hasSites && <p className="package-map-notice">No mapped sites. The point shows country context.</p>}
        </> : <div className="package-map-canvas package-map-placeholder">No mapped locations for this package.</div>}
        {snapshot?.activities.some((item) => item.geometry) && <ul className="package-map-legend" aria-label="Activity status legend">
          {Object.entries(activityLabels).map(([code, label]) => <li key={code} className="package-map-key" data-status={code}>{label}</li>)}
        </ul>}
      </div>
      <div className="package-map-timeline">
        {hasHistory ? <label htmlFor="package-map-date">Package timeline</label> : <strong>Package timeline</strong>}
        {hasHistory && <div className="package-map-slider">
          <input id="package-map-date" type="range" min={Date.parse(startDate) / dayMs} max={Date.parse(endDate) / dayMs}
            value={Date.parse(selectedDate) / dayMs} aria-valuetext={formatDate(selectedDate)}
            onChange={(event) => setDate(new Date(event.target.valueAsNumber * dayMs).toISOString().slice(0, 10))} />
          <div><time dateTime={startDate}>{formatDate(startDate)}</time><time dateTime={endDate}>{formatDate(endDate)}</time></div>
        </div>}
        {hasHistory ? <Button type="button" variant="outline" disabled={!date} onClick={() => { setDate(""); setRequestedDate(""); }}>Latest</Button>
          : <p>Earlier dates are unavailable.</p>}
      </div>
      {snapshot && <MapDetails snapshot={snapshot} selection={selection} onSelect={setSelection} />}
    </div>
  </section>;
}
