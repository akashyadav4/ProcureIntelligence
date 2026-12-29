"use client";

import "leaflet/dist/leaflet.css";
import { circleMarker, latLngBounds, map, tileLayer, type Map as LeafletMap } from "leaflet";
import { useEffect, useRef } from "react";
import own from "./explore.module.css";

export type Place = { id: string; projectId: string; title: string; at: [number, number]; approximate: boolean };

/** The places on a street map. The list beside it does the same for the keyboard and screen readers. */
export default function ProjectMap({ places, selected, onSelect }: { places: Place[]; selected?: string; onSelect: (projectId: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<LeafletMap>(null);

  useEffect(() => {
    if (!container.current) return;
    const view = map(container.current, { attributionControl: false, scrollWheelZoom: false, worldCopyJump: true }).setView([15, 20], 2);
    tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(view);
    instance.current = view;
    const size = new ResizeObserver(() => view.invalidateSize({ pan: false }));
    size.observe(container.current);
    return () => {
      size.disconnect();
      view.remove();
      instance.current = null;
    };
  }, []);

  useEffect(() => {
    const view = instance.current;
    if (!view) return;
    const markers = places.map((place) => {
      const chosen = place.projectId === selected;
      const label = document.createElement("span");
      label.textContent = place.title + (place.approximate ? " (approximate)" : "");
      return circleMarker(place.at, {
        radius: chosen ? 11 : 8, weight: chosen ? 4 : 2, color: chosen || place.approximate ? "#002244" : "#fff", fillColor: place.approximate ? "#fff" : "#0071bc", fillOpacity: 1,
        className: place.approximate ? own.approximate : undefined,
      }).bindTooltip(label).on("click", () => onSelect(place.projectId)).addTo(view);
    });
    return () => { for (const marker of markers) marker.remove(); };
  }, [places, selected, onSelect]);

  // The view follows the choice, or shows every place when there is none.
  useEffect(() => {
    const chosen = places.filter(({ projectId }) => projectId === selected);
    const bounds = latLngBounds((chosen.length ? chosen : places).map(({ at }) => at));
    if (bounds.isValid()) instance.current?.fitBounds(bounds, { maxZoom: 6, padding: [32, 32], animate: false });
  }, [places, selected]);

  return <div ref={container} className={own.map} role="region" aria-label="Map of project locations" />;
}
