import { codeLabel } from "@/app/workspace/planning/plan-data";
import { countryName, type CatalogProject } from "@/app/workspace/monitoring/monitoring-data";

export type BrowseProject = CatalogProject & { sector?: string | null; themes?: { name: string }[] };

/** The ways to browse, and where a project belongs in each. A project with several themes is in all of them. */
export const ways = {
  sector: { label: "Sector", many: "All sectors", none: "Sector not reported", of: ({ sector }: BrowseProject) => (sector ? [codeLabel(sector)] : []) },
  theme: { label: "Theme", many: "All themes", none: "Theme not reported", of: ({ themes }: BrowseProject) => (themes ?? []).map(({ name }) => name) },
  region: { label: "Region", many: "All regions", none: "Region not reported", of: ({ country }: BrowseProject) => (country.region ? [country.region] : []) },
  country: { label: "Country", many: "All countries", none: "Country not reported", of: ({ country }: BrowseProject) => [countryName(country.code) || country.name].filter(Boolean) as string[] },
};
export type Way = keyof typeof ways;

/** The groups of one way, by name, with the projects nobody has placed at the end. */
export function groupBy(way: Way, projects: BrowseProject[]) {
  const { of, none } = ways[way];
  const groups = new Map<string, BrowseProject[]>();
  for (const project of projects) for (const name of new Set(of(project).length ? of(project) : [none])) groups.set(name, [...(groups.get(name) ?? []), project]);
  return [...groups].map(([name, items]) => ({ name, items }))
    .sort((a, b) => Number(a.name === none) - Number(b.name === none) || a.name.localeCompare(b.name));
}

export const browseUrl = (way?: Way, name?: string) => `/browse${way ? `?${new URLSearchParams({ by: way, ...(name && { in: name }) })}` : ""}`;
