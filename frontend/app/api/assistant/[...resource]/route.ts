import { ID, proxyToApi, type ProxyEndpoint } from "@/lib/api-proxy";

/* The chat endpoints of the PRISM API contract, v0.5.
   A backend without these endpoints yet gives `not_available`, and the page then uses Ask PRISM. */
const endpoints: ProxyEndpoint[] = [
  { method: "GET", path: /^conversations$/, upstream: "/v1/assistant/", query: ["cursor", "limit"] },
  { method: "POST", path: /^conversations$/, upstream: "/v1/assistant/" },
  { method: "GET", path: new RegExp(`^conversations/${ID}$`), upstream: "/v1/assistant/" },
  { method: "POST", path: new RegExp(`^conversations/${ID}/messages$`), upstream: "/v1/assistant/", timeoutMs: 120_000 },
  { method: "PUT", path: new RegExp(`^messages/${ID}/feedback$`), upstream: "/v1/assistant/" },
  { method: "GET", path: new RegExp(`^evidence/${ID}$`), upstream: "/v1/" },
];

async function handle(request: Request, { params }: { params: Promise<{ resource: string[] }> }) {
  return proxyToApi(request, (await params).resource.join("/"), endpoints, {
    missing: "Chat is not available on this backend yet.",
    tooLong: "The message is too long. Shorten it and try again.",
  });
}

export { handle as GET, handle as POST, handle as PUT };
