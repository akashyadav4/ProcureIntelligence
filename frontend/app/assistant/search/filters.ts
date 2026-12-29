/** The filters of the search API, with the list its choices come from. The first five are always in view. */
export const filterFields = [
  { name: "country", label: "Country", list: "countries" },
  { name: "sector", label: "Sector", list: "sectors" },
  { name: "theme", label: "Theme", list: "themes" },
  { name: "practice", label: "Practice", list: "practices" },
  { name: "year", label: "Year" },
  { name: "region", label: "Region", list: "regions", advanced: true },
  { name: "procurement_type", label: "Procurement type", list: "procurement-types", advanced: true },
  { name: "method", label: "Method", list: "methods", advanced: true },
  { name: "document_type", label: "Document type", list: "document-types", advanced: true },
  { name: "language", label: "Language", advanced: true },
] as const;
export type FilterField = (typeof filterFields)[number];

/** What the results are narrowed to. The names are the ones the search API takes. */
export type Filters = Partial<Record<FilterField["name"], string>>;

const shapes: Partial<Record<FilterField["name"], RegExp>> = { country: /^[A-Z]{2}$/, year: /^(19|20)\d\d$/, language: /^[a-z]{2}$/ };

/** The filters in the page address. A value the API could not use is left out. */
export function readFilters(params: { get(name: string): string | null }): Filters {
  return Object.fromEntries(filterFields.flatMap(({ name }) => {
    const value = name === "country" ? params.get(name)?.toUpperCase() : params.get(name);
    return value && (shapes[name] ?? /^[\w-]{1,60}$/).test(value) ? [[name, value]] : [];
  }));
}

export const searchUrl = (q: string, view?: string, filters: Filters = {}) => `/assistant/search?${new URLSearchParams({ q, ...(view && { type: view }), ...filters })}`;
