import { z } from "zod";
import { isCatalogProject, type CatalogProject } from "@/app/workspace/monitoring/monitoring-data";

const text = z.string();
const maybe = text.nullish();
const number = z.number().nullish();
const flag = z.boolean().nullish();
const ids = z.array(text).optional();
const evidence = z.object({
  evidenceId: text, title: maybe, type: maybe, publishedOn: maybe, url: maybe, basis: maybe,
});
const rule = z.object({
  name: text.optional(),
  match: z.enum(["all", "any"]).optional(),
  enabled: z.boolean().optional(),
  conditions: z.array(z.object({ field: text, op: text, value: z.unknown() })),
});

export const mapSchema = z.object({
  projects: z.array(z.custom<CatalogProject>(isCatalogProject).and(z.object({
    sector: maybe, projectUrl: maybe, implementationStatus: maybe, latestProgressOn: maybe,
    implementingAgency: maybe, locationIds: ids, mapped: flag, openToday: flag, teamLeads: ids,
    themes: z.array(z.object({ name: text, level: number, sharePercent: number })).optional(),
  }))),
  locations: z.array(z.object({
    location_id: text, project_id: text, name: maybe, latitude: z.number().nullable(), longitude: z.number().nullable(),
    is_approximate: flag, implementation_status: maybe, evidenceIds: ids,
    country_code: maybe, mapped: flag, packageIds: ids, precision: maybe, type: maybe,
  })),
  packages: z.array(z.object({
    package_id: text, project_id: text, reference: maybe, description: maybe, category: maybe, method_code: maybe,
    status: maybe, contract_value_usd: number, estimated_usd: number, locationIds: z.array(text),
    agency: maybe, component: maybe, owner: maybe, duration_days: number, market_approach: maybe, review_type: maybe,
    first_notice_on: maybe, deadline_on: maybe, signed_on: maybe, plan_published_on: maybe, plan_ref: maybe, plan_status: maybe,
    evidence_id: maybe, evidence_page: number, url: maybe, contractIds: ids, contract_count: number,
    notice_count: number, warningIds: ids, mapped: flag,
  })),
  documents: z.array(evidence).optional(),
});

export const contractsSchema = z.object({
  entityType: z.literal("contracts"),
  total: z.number().int().nonnegative(),
  mapped: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  nextOffset: z.number().int().positive().nullable(),
  items: z.array(z.object({
    contract_id: text, package_id: maybe, description: maybe, supplier_name: maybe, amount_usd: number,
    signed_on: maybe, category: maybe, method_code: maybe, project_id: maybe, organisation_id: maybe,
    supplier_country_code: maybe, supplier_count: number, is_individual: flag, mapped: flag,
  })),
  documents: z.array(evidence).optional(),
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
export type MapEvidence = z.infer<typeof evidence>;

export const subjects = { projects: "Projects", locations: "Locations", packages: "Packages" };
export type MapSubject = keyof typeof subjects;

export function packageName(item: MapPackage) {
  return item.description?.trim() || item.reference || item.package_id;
}

export function hasCoordinates(location: MapLocation): location is MapLocation & { latitude: number; longitude: number } {
  return location.latitude !== null && location.longitude !== null;
}

export function locationContractsPath(location: MapLocation, offset = 0) {
  const name = location.name?.trim();
  if (!name) return null;
  const query = new URLSearchParams({
    type: "contracts", projectId: location.project_id, place: name, limit: "200",
  });
  if (offset) query.set("offset", String(offset));
  return `geospatial/records?${query}`;
}

export function packagesByLocation(packages: MapPackage[], pins: MapLocation[] = []) {
  const locations = new Map<string, MapPackage[]>();
  const byId = new Map(packages.map((item) => [item.package_id, item]));
  for (const item of packages) {
    for (const id of new Set(item.locationIds)) {
      const linked = locations.get(id);
      if (linked) linked.push(item);
      else locations.set(id, [item]);
    }
  }
  // Each API caps its reference lists, so use the links reported in both directions.
  for (const pin of pins) {
    const linked = locations.get(pin.location_id) ?? [];
    const seen = new Set(linked.map(({ package_id }) => package_id));
    for (const id of pin.packageIds ?? []) {
      const item = byId.get(id);
      if (item?.project_id === pin.project_id && !seen.has(id)) {
        seen.add(id);
        linked.push(item);
      }
    }
    if (linked.length) locations.set(pin.location_id, linked);
  }
  return locations;
}
