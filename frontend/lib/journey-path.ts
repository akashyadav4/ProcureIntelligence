// The backend path for a journey call, or undefined when the call is not one of the journey's own. The package or project id comes from the browser, so it is
// checked segment by segment and encoded: it can never add a query, a fragment or a ".." that leaves /v1/journey.

const PACKAGE_PATHS = new Set(["plan-row", "plan-links", "plan-checks", "award", "bidding-reading", "bidding-checks", "evaluation", "evaluation-reading", "evaluation-checks", "brief", "brief/sign",
  "brief/export", "outcome", "outcome/suggestion", "evidence-pack", "evidence-pack/export", "rules", "state"]);
const PROJECT_PATHS = new Set(["ppsd", "ppsd/history", "ppsd-checks", "ppsd-reading"]);

/** "P181295/SB-1": a project id and one or more segments. Real ids hold accents and punctuation ("SDP N° 004", "PI,IV"), so everything is allowed except what
 * could change the path: control characters, "?", "#", "%", a backslash, and empty, "." or ".." segments. The caller encodes each segment. */
function packageSegments(id: string): string[] | undefined {
  if (id.length > 512) return undefined;
  const [project, ...rest] = id.split("/");
  if (!/^P\d{6}$/.test(project) || !rest.length) return undefined;
  if (!rest.every((segment) => /^[^\x00-\x1f\x7f?#%\\]+$/.test(segment) && segment !== "." && segment !== "..")) return undefined;
  return [project, ...rest];
}

function scopedId(scope: string | null, id: string): boolean {
  if (scope === "project") return /^P\d{6}$/.test(id);
  if (scope === "package") return !!packageSegments(id);
  return false;
}

/** Whether a call carries a file: only a PPSD, a bidding document or an evaluation report to read does. Everything else is JSON. */
export function takesFile(path: string, method: string, contentType: string | null): boolean {
  return method === "POST" && /\/(ppsd|bidding|evaluation)-reading$/.test(path) && !!contentType?.startsWith("multipart/form-data;");
}

export function journeyBackendPath(resource: string[], query: URLSearchParams): string | undefined {
  const [kind, ...rest] = resource;
  const id = query.get("id") ?? "";
  const tail = rest.join("/");
  if (kind === "rule-pack" && !rest.length) return "/v1/journey/rule-pack";
  if (kind === "feedback" && !rest.length) return "/v1/journey/feedback";
  if (kind === "findings" && !rest.length) return scopedId(query.get("scope"), id) ? "/v1/journey/findings" : undefined;
  if (kind === "findings" && rest.length === 1 && /^[a-f0-9]{12}$/.test(rest[0])) return "/v1/journey/findings/" + rest[0];
  if (kind === "projects" && /^P\d{6}$/.test(id) && PROJECT_PATHS.has(tail)) return `/v1/journey/projects/${id}/${tail}`;
  if (kind === "packages" && (PACKAGE_PATHS.has(tail) || /^(state\/[1-8]|entries\/[34])$/.test(tail))) {
    const segments = packageSegments(id);
    if (segments) return `/v1/journey/packages/${segments.map(encodeURIComponent).join("/")}/${tail}`;
  }
  return undefined;
}
