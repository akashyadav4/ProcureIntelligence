import { apiToken, apiUrl } from "@/lib/server-config";

const headers = { "Cache-Control": "no-store" };

function errorResponse(status: number, message: string) {
  return Response.json({ message }, { status, headers });
}

export async function POST(request: Request) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") {
    return errorResponse(415, "Send the question as JSON.");
  }
  const body = await request.json().catch(() => null);
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question || question.length > 4_000) {
    return errorResponse(400, "Enter a question with 4,000 characters or fewer.");
  }

  const token = apiToken();
  if (!token) return errorResponse(503, "The PRISM server needs an API token.");

  try {
    const ask = (path: string) => fetch(apiUrl() + path, {
      method: "POST",
      headers: {
        Accept: "text/event-stream",
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify({ question }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(120_000)]),
    });
    // The hosted backend has the address without a version, and a local one has it under /v1.
    let upstream = await ask("/ask/stream");
    if (upstream.status === 404) {
      await upstream.body?.cancel();
      upstream = await ask("/v1/ask/stream");
    }

    const contentType = upstream.headers.get("Content-Type");
    if (!upstream.ok || !upstream.body || !contentType?.startsWith("text/event-stream")) {
      await upstream.body?.cancel();
      if (upstream.status === 404 || upstream.status === 501) {
        return errorResponse(501, "The backend cannot answer questions yet. You can still name a project or a package to open it.");
      }
      if (upstream.status === 429) return errorResponse(429, "The answer service is busy. Try again shortly.");
      if (upstream.status === 401 || upstream.status === 403) {
        return errorResponse(502, "The answer service rejected the PRISM server token.");
      }
      return errorResponse(502, "The answer service could not start a response. Try again.");
    }

    return new Response(upstream.body, { headers: { ...headers, "Content-Type": contentType } });
  } catch {
    return errorResponse(502, "The PRISM server could not reach the answer service. Try again.");
  }
}
