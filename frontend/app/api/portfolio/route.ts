import { proxyToApi, type ProxyEndpoint } from "@/lib/api-proxy";
import { portfolioFromApi } from "./portfolio-data";

const endpoints: ProxyEndpoint[] = [
  {
    method: "GET", path: /^portfolio$/, upstream: "/v1/", query: ["view", "scope", "period"], timeoutMs: 60_000,
    async read(ask, query) {
      const response = await ask(`/v1/portfolio?${query}`);
      if (!response.ok) return response;
      const portfolio = portfolioFromApi.safeParse(await response.json().catch(() => null));
      if (portfolio.success && portfolio.data.context.selectedScope === (query.get("scope") ?? "assigned")) {
        return Response.json(portfolio.data);
      }
      return Response.json({ title: "This backend did not return the requested portfolio." }, { status: 502 });
    },
  },
];

export function GET(request: Request) {
  return proxyToApi(request, "portfolio", endpoints, {
    missing: "This backend does not provide a portfolio overview.",
    tooLong: "The portfolio request is too long.",
  });
}
