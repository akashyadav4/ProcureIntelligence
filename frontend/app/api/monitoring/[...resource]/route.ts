import { z } from "zod";
import { apiToken, apiUrl } from "@/lib/server-config";
import { allRecords } from "../../map-records";
import { lacksPackages, ofProject, packageRecord, packageStates, projectDocuments, withCounts, withPackageList } from "../project-packages";

const recordsBackend = "https://procintel-admin.vercel.app/api/backend";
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
  const isMap = resource.length === 1 && resource[0] === "map";

  const id = query.get("id");

  let endpoint: string;
  let fallbackBackend: string | undefined;
  if (resource.length === 1 && resource[0] === "projects") {
    endpoint = "/v1/projects?limit=200&offset=0";
  } else if (resource.length === 3 && resource[0] === "projects" && /^P\d{6}$/.test(resource[1]) && resource[2] === "package-timelines") {
    endpoint = "/v1/projects/" + resource[1] + "/package-timelines?planned=true";
  } else if (resource.length === 2 && resource[0] === "projects" && /^P\d{6}$/.test(resource[1])) {
    fallbackBackend = recordsBackend;
    endpoint = "/v1/projects/" + resource[1] + "?include=packages";
  } else if (isMap || (resource.length === 1 && ["package", "package-detail", "risks-and-lessons", "actions", "timeline"].includes(resource[0]))) {
    if (!id || id.length > 512 || !/^P\d{6}\/[^\x00-\x1f\x7f]+$/.test(id)) {
      return errorResponse(400, "Check the package ID.");
    }
    const packagePath = "/v1/packages/" + encodeURIComponent(id);
    fallbackBackend = recordsBackend;
    if (isMap) {
      const asOf = query.get("asOf");
      const includeSatellite = query.get("includeSatellite");
      const mapQuery = new URLSearchParams();
      if (asOf !== null) {
        if (!z.iso.date().safeParse(asOf).success || asOf > new Date().toISOString().slice(0, 10)) {
          return errorResponse(400, "Select today or an earlier date in YYYY-MM-DD format.");
        }
        mapQuery.set("asOf", asOf);
      }
      if (includeSatellite !== null) {
        if (includeSatellite !== "true" && includeSatellite !== "false") {
          return errorResponse(400, "Use true or false for includeSatellite.");
        }
        mapQuery.set("includeSatellite", includeSatellite);
      }
      endpoint = packagePath + "/map" + (mapQuery.size ? "?" + mapQuery : "");
    } else if (resource[0] === "timeline") {
      endpoint = packagePath + "/timeline?planned=true";
    } else if (resource[0] === "risks-and-lessons" || resource[0] === "actions") {
      endpoint = packagePath + "/" + resource[0];
    } else {
      endpoint = packagePath + "?comparables=5";
    }
  } else {
    return errorResponse(404, "The monitoring API could not find this endpoint.");
  }

  const token = apiToken();
  if (!token) return errorResponse(503, "The PRISM server needs a monitoring API token.");

  try {
    const timeout = AbortSignal.timeout(["actions", "timeline"].includes(resource[0]) || resource[2] === "package-timelines" ? 90_000 : 20_000);
    const ask = (path: string) => fetch(apiUrl(fallbackBackend) + path, {
      headers: { Accept: "application/json", Authorization: "Bearer " + token },
      cache: "no-store",
      redirect: "error",
      signal: isMap ? AbortSignal.any([request.signal, timeout]) : timeout,
    });
    const response = await ask(endpoint);
    const kept = { "Cache-Control": "private, max-age=300" };

    // The packages come from the map's records when the backend does not send them with the project, or one by one.
    if (resource[0] === "projects" && resource.length < 3 && response.ok) {
      const body = await response.json();
      const listed = resource.length === 1 && Array.isArray(body?.projects);
      if (listed ? !body.projects.some(lacksPackages) : !lacksPackages(body)) return Response.json(body, { headers: kept });
      const { items, failed } = await allRecords(ask, "packages", ofProject(resource[1]));
      if (failed) return errorResponse(502, "The monitoring API did not send the packages of this project.");
      const packages = items as Parameters<typeof withCounts>[1];
      if (listed) {
        const states = await packageStates(ask, body.projects.map(({ projectId }: { projectId: string }) => projectId));
        return Response.json({ ...body, projects: body.projects.map((project: Record<string, unknown>) => withCounts(project, packages, states)) }, { headers: kept });
      }
      const [states, documents] = await Promise.all([packageStates(ask, [body.projectId]), body.documents ?? projectDocuments(ask, body.projectId)]);
      return Response.json({ ...withPackageList(body, packages, states), documents }, { headers: kept });
    }
    if (resource[0] === "package-detail" && (response.status === 404 || response.status === 501)) {
      const only = ofProject(id!.split("/")[0]);
      const [projects, packages] = await Promise.all([allRecords(ask, "projects", only), allRecords(ask, "packages", only)]);
      const record = packageRecord(id!, projects.items, packages.items as Parameters<typeof withCounts>[1]);
      if (record) return Response.json(record, { headers: kept });
    }

    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 501) return errorResponse(501, "The PRISM backend does not have this part yet.");
      if (response.status === 404) return errorResponse(404, "The monitoring API could not find this record.");
      if (response.status === 409 && resource[0] === "risks-and-lessons") {
        return errorResponse(409, "A country and a procurement method are required to assess this package.");
      }
      if (response.status === 422) return errorResponse(422, "A readable procurement plan is unavailable for this package.");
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
      headers: { "Cache-Control": isMap ? "private, no-store" : "private, max-age=300", "Content-Type": "application/json" },
    });
  } catch {
    return errorResponse(502, "The PRISM server could not reach the monitoring API. Try again.");
  }
}
