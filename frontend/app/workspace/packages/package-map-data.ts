import { z } from "zod";

const coordinate = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]).rest(z.number());
const line = z.array(coordinate).min(2);
const polygon = z.array(z.array(coordinate).min(4)).min(1);
const geometry = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Point"), coordinates: coordinate }),
  z.object({ type: z.literal("MultiPoint"), coordinates: z.array(coordinate).min(1) }),
  z.object({ type: z.literal("LineString"), coordinates: line }),
  z.object({ type: z.literal("MultiLineString"), coordinates: z.array(line).min(1) }),
  z.object({ type: z.literal("Polygon"), coordinates: polygon }),
  z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(polygon).min(1) }),
]);

const tile = z.object({
  id: z.string(),
  tileUrlTemplate: z.string().refine((url) =>
    (/^https:\/\//i.test(url) || /^\/(?![/\\])/.test(url)) && ["{z}", "{x}", "{y}"].every((key) => url.includes(key))),
  attribution: z.string(),
  maxZoom: z.number().int().nonnegative(),
});

const date = z.iso.date();
const ids = z.array(z.string());
const activity = z.object({
  id: z.string(), name: z.string(), siteIds: ids,
  geometry: geometry.nullish(),
  status: z.enum(["planned", "in_progress", "completed", "unknown"]),
  statusOn: date.nullish(),
  plannedStartOn: date.nullish(), plannedEndOn: date.nullish(),
  actualStartOn: date.nullish(), actualEndOn: date.nullish(),
  progress: z.object({
    completed: z.number(), total: z.number().nullish(), unit: z.string(),
    reportedOn: date.nullish(), sourceIds: ids,
  }).nullish(),
  sourceIds: ids,
});

export const packageMapSchema = z.object({
  packageId: z.string(),
  asOf: date,
  snapshotStatus: z.enum(["available", "partial", "unavailable"]),
  stage: z.object({ code: z.string(), sourceIds: ids }),
  timeline: z.object({ startDate: date.nullable(), endDate: date }),
  sites: z.object({
    type: z.literal("FeatureCollection"),
    features: z.array(z.object({
      type: z.literal("Feature"), id: z.string(), geometry,
      properties: z.object({ name: z.string(), precision: z.string(), sourceIds: ids }),
    })),
  }),
  activities: z.array(activity),
  layers: z.object({
    baseMap: tile,
    satellite: z.object({
      status: z.enum(["available", "not_requested", "unavailable"]),
      layer: tile.extend({ capturedOn: date, coverage: geometry.nullish() }).nullable(),
      reason: z.string().nullish(),
    }),
  }),
  sources: z.array(z.object({ id: z.string(), label: z.string(), url: z.string().nullish() })),
});

export type MapSnapshot = z.infer<typeof packageMapSchema>;
export type MapActivity = z.infer<typeof activity>;
export type MapSelection = { kind: "site" | "activity"; id: string };

export const activityLabels: Record<MapActivity["status"], string> = {
  planned: "Planned",
  in_progress: "In progress",
  completed: "Completed",
  unknown: "Unknown",
};
