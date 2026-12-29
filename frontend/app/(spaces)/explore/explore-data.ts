import { z } from "zod";
import { isCatalogProject, type CatalogProject } from "@/app/workspace/monitoring/monitoring-data";

const text = z.string();
const maybe = text.nullish();
const rule = z.object({
  name: text.optional(),
  match: z.enum(["all", "any"]).optional(),
  enabled: z.boolean().optional(),
  conditions: z.array(z.object({ field: text, op: text, value: z.unknown() })),
});

export const mapSchema = z.object({
  projects: z.array(z.custom<CatalogProject>(isCatalogProject).and(z.object({
    sector: maybe, projectUrl: maybe, implementationStatus: maybe, latestProgressOn: maybe,
  }))),
  locations: z.array(z.object({
    location_id: text, project_id: text, name: maybe, latitude: z.number().nullable(), longitude: z.number().nullable(),
    is_approximate: z.boolean().nullish(), implementation_status: maybe, evidenceIds: z.array(text).optional(),
  })),
  packages: z.array(z.object({
    package_id: text, project_id: text, reference: maybe, description: maybe, category: maybe, method_code: maybe,
    status: maybe, contract_value_usd: z.number().nullish(), estimated_usd: z.number().nullish(), locationIds: z.array(text),
  })),
});

export const sourcesSchema = z.object({
  sources: z.array(z.object({
    sourceId: text, title: text, description: text, provider: text, records: z.number().nullish(),
  })),
});

export const answerSchema = z.object({
  answer: text, clarification: maybe, limitations: z.array(text),
  mapChanges: z.object({
    subject: text.optional(), projectId: text.optional(), rules: z.array(rule).optional(),
    colourBy: text.optional(), sizeBy: text.optional(), selectedLocationIds: z.array(text).optional(),
  }).nullish(),
  documents: z.array(z.object({ evidenceId: text, title: maybe, publishedOn: maybe, url: maybe })),
});

export type MapData = z.infer<typeof mapSchema>;
export type MapProject = MapData["projects"][number];
export type MapLocation = MapData["locations"][number];
export type MapPackage = MapData["packages"][number];
export type MapRule = z.infer<typeof rule>;
export type MapAnswer = z.infer<typeof answerSchema>;
export type MapSource = z.infer<typeof sourcesSchema>["sources"][number];

export const subjects = { projects: "Projects", locations: "Locations", packages: "Packages" };
export type MapSubject = keyof typeof subjects;

export function packageName(item: MapPackage) {
  return item.description?.trim() || item.reference || item.package_id;
}

export function hasCoordinates(location: MapLocation): location is MapLocation & { latitude: number; longitude: number } {
  return location.latitude !== null && location.longitude !== null;
}

export function packagesByLocation(packages: MapPackage[]) {
  const locations = new Map<string, MapPackage[]>();
  for (const item of packages) {
    for (const id of new Set(item.locationIds)) {
      const linked = locations.get(id);
      if (linked) linked.push(item);
      else locations.set(id, [item]);
    }
  }
  return locations;
}
