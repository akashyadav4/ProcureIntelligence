import { ID, proxyToApi, type ProxyEndpoint } from "@/lib/api-proxy";

/* The plan endpoints of the PRISM API contract, v0.5, for phases 1 and 2.
   `project_id` on the list is not in the contract yet: without it, a project cannot ask for its own plans. */
const endpoints: ProxyEndpoint[] = [
  { method: "GET", path: /^plans$/, upstream: "/v1/workspace/", query: ["project_id", "view", "status", "q", "cursor", "limit"] },
  { method: "POST", path: /^plans$/, upstream: "/v1/workspace/" },
  { method: "GET", path: new RegExp(`^plans/${ID}$`), upstream: "/v1/workspace/" },
  { method: "PATCH", path: new RegExp(`^plans/${ID}$`), upstream: "/v1/workspace/" },
  { method: "GET", path: new RegExp(`^plans/${ID}/(?:lessons|market|methods|timeline)$`), upstream: "/v1/workspace/", timeoutMs: 60_000 },
];

const ask = (request: Request, path: string) => proxyToApi(request, path, endpoints, {
  missing: "Planning is not available on this backend yet.",
  tooLong: "The plan details are too long. Shorten them and try again.",
});

type Listed = { items?: { id: string; project_id?: string | null }[] };
/** A backend that does not know `project_id` sends every plan, without its project. The plans themselves say which project they are for. */
async function plansOf(projectId: string, request: Request) {
  const reply = await ask(request, "plans");
  if (!reply.ok) return reply;
  const list: Listed = await reply.json();
  const items = await Promise.all((list.items ?? []).map(async (item) => {
    if ("project_id" in item) return item;
    const plan = await ask(new Request(new URL("/", request.url), { signal: request.signal }), `plans/${item.id}`);
    return plan.ok ? { ...item, project_id: ((await plan.json()) as { project_id?: string | null }).project_id } : item;
  }));
  return Response.json({ ...list, items: items.filter(({ project_id }) => project_id === projectId) }, { headers: { "Cache-Control": "no-store" } });
}

async function handle(request: Request, { params }: { params: Promise<{ resource: string[] }> }) {
  const path = (await params).resource.join("/");
  const projectId = new URL(request.url).searchParams.get("project_id");
  return request.method === "GET" && path === "plans" && projectId ? plansOf(projectId, request) : ask(request, path);
}

export { handle as GET, handle as POST, handle as PATCH };
