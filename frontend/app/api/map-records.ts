/* The backend sends the map as totals, and the records behind it a page at a time. These read every page of one kind and
   put them together in the shape the screens read. */
import { packageStates, withCounts } from "./monitoring/project-packages";

type Ask = (path: string) => Promise<Response>;
type Row = Record<string, unknown>;
type Kind = "projects" | "packages" | "locations";

const PAGE = 200; // the most the backend sends at once
const AT_ONCE = 6;

export const recordsPath = (type: Kind, query: URLSearchParams, offset = 0) => {
  const asked = new URLSearchParams(query);
  asked.set("type", type);
  asked.set("limit", String(PAGE));
  asked.set("offset", String(offset));
  return `/v1/geospatial/records?${asked}`;
};

/** Every record of one kind. A reply that is not a page is given back as `failed`, for the caller to answer with. */
export async function allRecords(ask: Ask, type: Kind, query = new URLSearchParams()): Promise<{ items: Row[]; failed?: Response }> {
  const first = await ask(recordsPath(type, query));
  if (!first.ok) return { items: [], failed: first };
  const { items = [], total = 0 } = await first.json();
  const offsets: number[] = [];
  for (let offset = PAGE; offset < total; offset += PAGE) offsets.push(offset);
  for (let start = 0; start < offsets.length; start += AT_ONCE) {
    const replies = await Promise.all(offsets.slice(start, start + AT_ONCE).map((offset) => ask(recordsPath(type, query, offset))));
    const failed = replies.find(({ ok }) => !ok);
    if (failed) return { items: [], failed };
    for (const reply of replies) items.push(...(await reply.json()).items);
  }
  return { items };
}

/** The map as the screens read it: the projects with their package counts, their places and their packages. */
export async function mapRecords(ask: Ask, query: URLSearchParams): Promise<Response> {
  const [projects, locations, packages] = await Promise.all((["projects", "locations", "packages"] as const).map((type) => allRecords(ask, type, query)));
  const failed = projects.failed ?? locations.failed ?? packages.failed;
  if (failed) return failed;
  const listed = packages.items as Parameters<typeof withCounts>[1];
  const states = await packageStates(ask, projects.items.map(({ projectId }) => String(projectId)));
  return Response.json({ projects: projects.items.map((project) => withCounts(project, listed, states)), locations: locations.items, packages: packages.items });
}
