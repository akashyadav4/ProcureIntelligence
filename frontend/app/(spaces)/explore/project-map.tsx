"use client";

import { divIcon, latLngBounds, map, marker, tileLayer, type Map as LeafletMap, type Marker } from "leaflet";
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
  const pins = useRef(new Map<string, Marker>());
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
      const diameter = Math.round((place.radius ?? 7) * 1.3 + 12);
      const body = document.createElement("span");
      body.className = "explorePinBody";
      body.style.setProperty("--pin-color", place.color ?? "var(--wb-primary)");
      body.style.setProperty("--pin-size", `${diameter}px`);
      if (place.approximate) body.dataset.approximate = "";
      const label = document.createElement("span");
      label.className = "explorePinLabel";
      label.textContent = place.title;
      body.append(label);
      const name = place.title + (place.approximate ? " (approximate)" : "");
      const pin = marker(place.at, {
        icon: divIcon({ html: body, className: "explorePin", iconSize: [diameter, diameter + 5], iconAnchor: [diameter / 2, diameter + 5] }),
      }).on({
        click: () => onSelect(place),
        keydown: ({ originalEvent }: import("leaflet").LeafletKeyboardEvent) => {
          if (originalEvent.key === "Enter" || originalEvent.key === " ") {
            originalEvent.preventDefault();
            onSelect(place);
          }
        },
      }).addTo(view);
      pin.getElement()?.setAttribute("aria-label", name);
      return [place.id, pin] as const;
    });
    pins.current = new Map(markers);
    return () => { for (const [, pin] of markers) pin.remove(); };
  }, [places, onSelect]);

  useEffect(() => {
    for (const [id, pin] of pins.current) {
      pin.getElement()?.setAttribute("aria-pressed", String(id === selected));
      pin.setZIndexOffset(id === selected ? 1000 : 0);
    }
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
