const backend = "https://procintel-demo.vercel.app/api/backend";
const headers = { "Cache-Control": "no-store" };

function errorResponse(status: number, message: string) {
  return Response.json({ message }, { status, headers });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ resource: string[] }> },
) {
  const { resource } = await params;
  const query = new URL(request.url).searchParams;

  let endpoint: string;
  if (resource.length === 1 && resource[0] === "projects") {
    endpoint = "/v1/projects?limit=200&offset=0";
  } else if (resource.length === 2 && resource[0] === "projects" && /^P\d{6}$/.test(resource[1])) {
    endpoint = "/v1/projects/" + resource[1] + "?include=packages";
  } else if (resource.length === 1 && ["package", "package-detail", "risks-and-lessons"].includes(resource[0])) {
    const id = query.get("id");
    if (!id || id.length > 512 || !/^P\d{6}\/[^\x00-\x1f\x7f]+$/.test(id)) {
      return errorResponse(400, "Check the package ID.");
    }
    const packagePath = "/v1/packages/" + encodeURIComponent(id);
    if (resource[0] === "package") endpoint = "/monitoring/package?" + new URLSearchParams({ id });
    else if (resource[0] === "risks-and-lessons") endpoint = packagePath + "/risks-and-lessons";
    else endpoint = packagePath;
  } else {
    return errorResponse(404, "The monitoring API could not find this endpoint.");
  }

  const token = process.env.PROCINTEL_MONITORING_TOKEN;
  if (!token) return errorResponse(503, "The PRISM server needs a monitoring API token.");

  try {
    const response = await fetch(backend + endpoint, {
      headers: { Accept: "application/json", Authorization: "Bearer " + token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });

    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 404) return errorResponse(404, "The monitoring API could not find this record.");
      if (response.status === 401 || response.status === 403) {
        return errorResponse(502, "The monitoring API rejected the PRISM server token.");
      }
      return errorResponse(502, "The monitoring API could not load the data. Try again.");
    }

    if (!response.headers.get("content-type")?.includes("application/json")) {
      await response.body?.cancel();
      return errorResponse(502, "The monitoring API returned an unreadable response.");
    }

    return new Response(response.body, {
      headers: { "Cache-Control": "private, max-age=300", "Content-Type": "application/json" },
    });
  } catch {
    return errorResponse(502, "The PRISM server could not reach the monitoring API. Try again.");
  }
}
