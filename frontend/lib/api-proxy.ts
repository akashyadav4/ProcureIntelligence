import { apiToken, apiUrl } from "./server-config";

/* Passes a request from the browser to the PRISM API contract, v0.5. The server adds the token, so the browser never holds it. */
export type ProxyEndpoint = { method: string; path: RegExp; upstream: string; query?: string[]; timeoutMs?: number;
  /** Puts an answer together from several calls, in place of passing one through. */
  read?: (ask: (path: string) => Promise<Response>, query: URLSearchParams) => Promise<Response> };

/** One ID in a path. */
export const ID = "[\\w~-][\\w.~-]{0,127}";
const MAX_BODY = 110_000;
const headers = { "Cache-Control": "no-store" };

function problem(status: number, code: string, title: string) {
  return Response.json({ type: "about:blank", title, status, code }, { status, headers });
}

/** The backend answers a missing record with a `code`. Without one, or with a 501, it does not have the endpoint yet. */
async function notBuilt(reply: Response) {
  if (reply.status === 501) return true;
  if (reply.status !== 404) return false;
  const body = await reply.clone().json().catch(() => null);
  return typeof body?.code !== "string";
}

export async function proxyToApi(request: Request, path: string, endpoints: ProxyEndpoint[], { missing, tooLong }: { missing: string; tooLong: string }) {
  const endpoint = endpoints.find((item) => item.method === request.method && item.path.test(path));
  if (!endpoint) return problem(404, "not_found", "This page could not be found.");

  const url = new URL(request.url);
  let body: string | undefined;
  if (request.method !== "GET") {
    if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") {
      return problem(415, "unsupported_type", "Send the request as JSON.");
    }
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin && origin !== `${url.protocol}//${request.headers.get("Host")}`) {
      return problem(403, "forbidden", "Send this request from PRISM.");
    }
    body = await request.text();
    if (body.length > MAX_BODY) return problem(413, "too_large", tooLong);
  }

  const token = apiToken();
  if (!token) return problem(503, "not_available", "The PRISM server needs an API token.");

  const query = new URLSearchParams();
  for (const name of endpoint.query ?? []) if (url.searchParams.has(name)) query.set(name, url.searchParams.get(name)!);
  const ifMatch = request.headers.get("If-Match");
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(endpoint.timeoutMs ?? 20_000)]);
    const ask = (to: string) => fetch(apiUrl() + to, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", redirect: "error", signal });
    const upstream = endpoint.read ? await endpoint.read(ask, query) : await fetch(apiUrl() + endpoint.upstream + path + (query.size ? `?${query}` : ""), {
      method: request.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(ifMatch && { "If-Match": ifMatch }),
      },
      body,
      cache: "no-store",
      redirect: "error",
      signal,
    });
    if (await notBuilt(upstream)) {
      await upstream.body?.cancel();
      return problem(501, "not_available", missing);
    }
    if (upstream.status === 401 || upstream.status === 403) {
      await upstream.body?.cancel();
      return problem(502, "refused", "The PRISM API refused the server's token.");
    }
    const etag = upstream.headers.get("ETag");
    const file = upstream.headers.get("Content-Disposition");
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        ...headers,
        ...(upstream.status !== 204 && { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json" }),
        ...(etag && { ETag: etag }),
        ...(file && { "Content-Disposition": file, "X-Content-Type-Options": "nosniff" }),
      },
    });
  } catch {
    return problem(502, "unreachable", "The PRISM API could not be reached. Try again.");
  }
}
