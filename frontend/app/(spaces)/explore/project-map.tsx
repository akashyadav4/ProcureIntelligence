"use client";

import { circleMarker, latLngBounds, map, tileLayer, type Map as LeafletMap } from "leaflet";
import { Crosshair, Globe2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export type Place = {
  id: string;
  projectId: string;
  title: string;
  at: [number, number];
  approximate: boolean;
  color?: string;
  radius?: number;
};

function fit(view: LeafletMap, places: Place[]) {
  const bounds = latLngBounds(places.map(({ at }) => at));
  if (bounds.isValid()) view.fitBounds(bounds, { maxZoom: 10, padding: [54, 60], animate: false });
  else view.setView([15, 20], 2, { animate: false });
}

/** Results provide a keyboard-accessible way to select the same locations. */
export default function ProjectMap({ places, selected, onSelect }: {
  places: Place[];
  selected?: string;
  onSelect: (place: Place) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<LeafletMap>(null);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    const view = map(container.current, { attributionControl: false, scrollWheelZoom: false, worldCopyJump: true }).setView([15, 20], 2);
    const tiles = tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 })
      .on("tileerror", () => setTileError(true))
      .on("tileload", () => setTileError(false))
      .addTo(view);
    instance.current = view;
    const size = new ResizeObserver(() => view.invalidateSize({ pan: false }));
    size.observe(container.current);
    return () => {
      size.disconnect();
      tiles.off();
      view.remove();
      instance.current = null;
    };
  }, []);

  useEffect(() => {
    const view = instance.current;
    if (!view) return;
    const markers = places.map((place) => {
      const chosen = place.id === selected;
      const label = document.createElement("span");
      label.textContent = place.title + (place.approximate ? " (approximate)" : "");
      const color = place.color ?? "#0071bc";
      return circleMarker(place.at, {
        radius: (place.radius ?? 7) + (chosen ? 2 : 0),
        weight: chosen ? 3 : 2,
        color: place.approximate || chosen ? "#002244" : "#fff",
        fillColor: place.approximate && !place.color ? "#fff" : color,
        fillOpacity: 1,
        className: place.approximate ? "exploreApproximate" : undefined,
      }).bindTooltip(label).on("click", () => onSelect(place)).addTo(view);
    });
    return () => { for (const marker of markers) marker.remove(); };
  }, [places, selected, onSelect]);

  useEffect(() => {
    if (instance.current) fit(instance.current, places);
  }, [places]);

  useEffect(() => {
    const point = places.find(({ id }) => id === selected);
    if (point && instance.current) instance.current.setView(point.at, Math.max(10, instance.current.getZoom()), { animate: false });
  }, [places, selected]);

  return <>
    <div ref={container} className="exploreMap" role="region" aria-label="Map of project locations" />
    <div className="exploreMapNavigation" aria-label="Map view">
      <Button type="button" variant="outline" size="icon-sm" aria-label="Fit map to results" title="Fit map to results"
        onClick={() => { if (instance.current) fit(instance.current, places); }}><Crosshair aria-hidden /></Button>
      <Button type="button" variant="outline" size="icon-sm" aria-label="Show world map" title="Show world map"
        onClick={() => instance.current?.setView([15, 20], 2, { animate: false })}><Globe2 aria-hidden /></Button>
    </div>
    {tileError && <p className="exploreMapNotice" role="status">The base map is unavailable. You can still inspect the results.</p>}
    <a className="exploreAttribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
  </>;
}
