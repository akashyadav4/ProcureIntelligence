"use client";

import "leaflet/dist/leaflet.css";
import { circleMarker, geoJSON, latLngBounds, map, tileLayer, type Map as LeafletMap, type PathOptions } from "leaflet";
import { useEffect, useRef } from "react";
import { activityLabels, type MapSelection, type MapSnapshot } from "./package-map-data";

type SatelliteLayer = NonNullable<MapSnapshot["layers"]["satellite"]["layer"]>;

export default function PackageMapCanvas({ snapshot, satellite, onSelect }: {
  snapshot: MapSnapshot;
  satellite: SatelliteLayer | null;
  onSelect: (selection: MapSelection) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<LeafletMap>(null);
  const { sites, activities, layers: { baseMap } } = snapshot;

  useEffect(() => {
    if (!container.current) return;
    const view = map(container.current, { attributionControl: false, scrollWheelZoom: false }).setView([0, 0], 2);
    view.createPane("packageSatellite").style.zIndex = "250";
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
    const base = tileLayer(baseMap.tileUrlTemplate, {
      maxNativeZoom: baseMap.maxZoom, maxZoom: 20,
    }).addTo(view);
    return () => { base.remove(); };
  }, [baseMap]);

  useEffect(() => {
    const view = instance.current;
    if (!view || !satellite) return;
    const newest = tileLayer(satellite.tileUrlTemplate, {
      pane: "packageSatellite", maxNativeZoom: satellite.maxZoom, maxZoom: 20,
      bounds: satellite.coverage ? geoJSON(satellite.coverage).getBounds() : undefined,
    }).addTo(view);
    return () => { newest.remove(); };
  }, [satellite]);

  useEffect(() => {
    const view = instance.current;
    if (!view) return;
    const preciseBounds = latLngBounds([]);
    const contextBounds = latLngBounds([]);

    const draw = (geometry: MapSnapshot["sites"]["features"][number]["geometry"], title: string,
      selection: MapSelection, style: PathOptions, radius: number) => {
      const layer = geoJSON(geometry, {
        style,
        pointToLayer: (_, location) => circleMarker(location, { ...style, radius }),
      }).addTo(view);
      const label = document.createElement("span");
      label.textContent = title;
      layer.bindTooltip(label).on("click", () => onSelect(selection));
      return layer;
    };

    const shapes = sites.features.map((site) => {
      const country = site.properties.precision === "country";
      const layer = draw(site.geometry, site.properties.name + (country ? " · Country context" : ""), { kind: "site", id: site.id }, {
        color: country ? "var(--wb-line-strong)" : "var(--wb-navy)", weight: 2, fillOpacity: country ? 0.8 : 0.09,
        fillColor: country ? "#fff" : undefined,
        dashArray: country || site.properties.precision === "approximate" ? "4 4" : undefined,
      }, country ? 8 : 6);
      (country ? contextBounds : preciseBounds).extend(layer.getBounds());
      return layer;
    });
    for (const activity of activities) {
      if (!activity.geometry) continue;
      const layer = draw(activity.geometry, activity.name + " · " + activityLabels[activity.status], { kind: "activity", id: activity.id }, {
        color: `var(--package-map-${activity.status})`,
        weight: 3, fillOpacity: 0.24,
        dashArray: activity.status === "planned" ? "7 5" : undefined,
      }, 7);
      preciseBounds.extend(layer.getBounds());
      shapes.push(layer);
    }

    if (preciseBounds.isValid()) view.fitBounds(preciseBounds, { maxZoom: 15, padding: [28, 28], animate: false });
    else if (contextBounds.isValid()) view.fitBounds(contextBounds, { maxZoom: 6, padding: [28, 28], animate: false });

    return () => { for (const shape of shapes) shape.remove(); };
  }, [sites, activities, onSelect]);

  return <div ref={container} className="package-map-canvas" role="region" aria-label="Package locations map" />;
}
