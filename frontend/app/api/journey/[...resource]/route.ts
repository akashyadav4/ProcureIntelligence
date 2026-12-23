import { journeyBackendPath, takesFile } from "@/lib/journey-path";
import { journeyApiUrl, journeyToken } from "@/lib/server-config";

// The specialist journey: forwards a fixed set of calls to the PRISM backend that keeps the journey records. The package or project id
// travels in the query (?id=) because a package id contains a slash.

const headers = { "Cache-Control": "no-store" };
const FORWARDED_QUERY = ["reviewType", "method", "version", "lessons"];

function errorResponse(status: number, message: string) {
  return Response.json({ message }, { status, headers });
}

async function forward(request: Request, { params }: { params: Promise<{ resource: string[] }> }) {
  const { resource } = await params;
  const query = new URL(request.url).searchParams;
  const path = journeyBackendPath(resource, query);
  if (!path) return errorResponse(404, "The journey API could not find this endpoint.");
  const token = journeyToken();
  const forwarded = new URLSearchParams();
  for (const key of FORWARDED_QUERY) if (query.has(key)) forwarded.set(key, query.get(key)!);
  if (path === "/v1/journey/findings") for (const key of ["scope", "id", "step"]) if (query.has(key)) forwarded.set(key, query.get(key)!);
  const hasBody = request.method !== "GET";
  const sent = request.headers.get("content-type");
  const file = takesFile(path, request.method, sent);
  try {
    const response = await fetch(journeyApiUrl() + path + (forwarded.size ? "?" + forwarded : ""), {
      method: request.method,
      headers: {
        Accept: "application/json, application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ...(hasBody ? { "Content-Type": file ? sent! : "application/json" } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: hasBody ? (file ? await request.arrayBuffer() : await request.text()) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(90_000),
    });
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel();
      return errorResponse(502, "The journey backend rejected the PRISM server token.");
    }
    if (response.status >= 500 && response.status !== 503) {
      await response.body?.cancel();
      return errorResponse(502, "The journey backend could not answer. Try again.");
    }
    const type = response.headers.get("content-type") ?? "application/json";
    return new Response(response.body, {
      status: response.status,
      headers: { ...headers, "Content-Type": type, ...(response.headers.get("content-disposition") ? { "Content-Disposition": response.headers.get("content-disposition")! } : {}) },
    });
  } catch {
    return errorResponse(502, "The PRISM server could not reach the journey backend. Is the local API running?");
  }
}

export const GET = forward;
export const PUT = forward;
export const POST = forward;
export const PATCH = forward;
