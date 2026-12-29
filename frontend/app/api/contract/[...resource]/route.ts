import { ID, proxyToApi, type ProxyEndpoint } from "@/lib/api-proxy";
import { documentCounts, documentLibrary } from "../../document-library";
import { mapRecords } from "../../map-records";
import { planAnalysis } from "../../plan-analysis";
import { riskRecords } from "../../risk-records";

/* The endpoints of the PRISM API contract, v0.5, that the pages in app/(spaces) use. Plans themselves are in /api/workspace. */
const get = (path: string, query?: string[]): ProxyEndpoint => ({ method: "GET", path: new RegExp(`^${path}$`), upstream: "/v1/", query });
const send = (method: "POST" | "PATCH" | "PUT" | "DELETE", path: string, timeoutMs?: number): ProxyEndpoint => ({ method, path: new RegExp(`^${path}$`), upstream: "/v1/", timeoutMs });
const plan = `workspace/plans/${ID}`;
const paged = ["cursor", "limit"];
const slow = 60_000;

const endpoints: ProxyEndpoint[] = [
  get("workspace"), get("workspace/watch-list", paged),
  get(`${plan}/(?:sections|sources|risks|checks/${ID}|sections/${ID}/suggestions)`),
  send("POST", `${plan}/sources`), send("PATCH", `${plan}/sections/${ID}`),
  send("POST", `${plan}/(?:plan-check|sections/${ID}/draft-check)`, slow),
  get("workspace/(?:notes|tasks|artifacts)", ["plan_id", "status", "q", ...paged]), get(`workspace/(?:notes|artifacts)/${ID}`),
  send("POST", "workspace/(?:notes|tasks|artifacts|extensions|watch-list)"), send("PATCH", `workspace/(?:notes|tasks|recommendations)/${ID}`),
  send("DELETE", `workspace/(?:notes|artifacts|watch-list)/${ID}`),
  send("POST", `${plan}/export`, slow), get(`exports/${ID}(?:/file)?`), get("guidance", ["context", "plan_id"]),
  get("workspace/extensions", ["type", ...paged]), get(`workspace/extensions/${ID}/(?:validation|matches)`),
  send("PUT", `workspace/extensions/${ID}/matches/${ID}/decision`),
  get("experts", ["plan_id", "q"]),
  get("documents", ["plan_id", "q", ...paged]), get(`documents/${ID}`),
  send("POST", "briefs", slow), get(`briefs/${ID}(?:/reviews)?`), send("POST", `briefs/${ID}/(?:reviews|sign-off)`),
  get("scenario-options"), get("scenarios", ["plan_id", "test_type", ...paged]), get(`scenarios/${ID}`),
  send("POST", "scenarios", slow), send("POST", `scenarios/${ID}/save-to-plan`),
  get("search", ["q", "type", "country", "region", "sector", "theme", "practice", "procurement_type", "method", "document_type", "year", "language", ...paged]), send("POST", "search/answer", slow),
  get("dimensions/[a-z-]+", paged), send("POST", "guided-approach"),
  // The map is in the backend, not in the contract.
  { ...get("geospatial", ["country", "sector", "projectId", "rules"]), read: mapRecords, timeoutMs: slow },
  {
    ...get("geospatial/records", ["type", "projectId", "place", "limit", "offset"]),
    read: (ask, query) => ["locations", "contracts"].some((type) => type === query.get("type"))
      ? ask(`/v1/geospatial/records?${query}`)
      : Promise.resolve(Response.json({ title: "Choose locations or contracts." }, { status: 400 })),
  },
  get("geospatial/data"), send("POST", "geospatial/ask", slow),
  { ...get("document-library", ["project_id"]), read: documentLibrary, timeoutMs: slow },
  { ...get("document-counts"), read: documentCounts },
  { ...get("risk", ["project_id"]), read: riskRecords, timeoutMs: slow },
  { ...get("plan-analysis", ["project_id"]), read: planAnalysis, timeoutMs: slow },
  send("POST", "data-queries", slow),
  get("workbench/(?:reports|report-templates|conflicts|missing-results)", paged), get(`workbench/reports/${ID}`),
  send("POST", "workbench/reports"), send("PUT", `workbench/(?:reports|missing-results)/${ID}`), send("POST", `workbench/conflicts/${ID}/resolution`),
];

async function handle(request: Request, { params }: { params: Promise<{ resource: string[] }> }) {
  const path = (await params).resource.join("/");
  return proxyToApi(request, path, endpoints, {
    missing: "The backend does not have this part yet.",
    tooLong: "The text is too long. Shorten it and try again.",
  });
}

export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE };
