"use client";

import { useEffect, useRef, useState } from "react";
import { API_BASE } from "@/lib/api/client";

// Swagger UI, pinned, from the jsDelivr CDN (the bundle is large and only this admin page needs it). That is an outside service, so
// it is off unless the admin app is built with NEXT_PUBLIC_SWAGGER_CDN=on; without it the page lists the endpoints as plain text.
const SWAGGER_ON = process.env.NEXT_PUBLIC_SWAGGER_CDN === "on";
const SWAGGER = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14";
interface Row { group: string; method: string; path: string; summary: string }

type SwaggerBundle = (opts: Record<string, unknown>) => unknown;
declare global { interface Window { SwaggerUIBundle?: SwaggerBundle } }

function loadOnce(): Promise<SwaggerBundle> {
  if (window.SwaggerUIBundle) return Promise.resolve(window.SwaggerUIBundle);
  return new Promise((ok, fail) => {
    if (!document.querySelector(`link[href="${SWAGGER}/swagger-ui.css"]`)) {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = `${SWAGGER}/swagger-ui.css`;
      document.head.appendChild(css);
    }
    const s = document.createElement("script");
    s.src = `${SWAGGER}/swagger-ui-bundle.js`;
    s.crossOrigin = "anonymous";
    s.onload = () => (window.SwaggerUIBundle ? ok(window.SwaggerUIBundle) : fail(new Error("Swagger UI did not load")));
    s.onerror = () => fail(new Error("could not load Swagger UI from the CDN"));
    document.body.appendChild(s);
  });
}

/** The backend's own API description (FastAPI's /openapi.json), shown in Swagger UI. Its server is set to this app's
 * backend proxy, so "Try it out" calls go through the same signed-in route as every page. */
export function ApiDocs() {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<string>("loading the API description…");
  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState<{ version: string; paths: number; groups: [string, number][] } | null>(null);
  useEffect(() => {
    let gone = false;
    (async () => {
      try {
        // the admin-only copy works while PROCINTEL_DOCS=off hides /openapi.json from the public; older backends lack it
        let res = await fetch(`${API_BASE}/data/openapi`, { cache: "no-store" });
        if (res.status === 404) res = await fetch(`${API_BASE}/openapi.json`, { cache: "no-store" });
        if (!res.ok) throw new Error(res.status === 404 ? "this backend does not give out its API description yet: restart it with the current code" : `the API description: ${res.status}`);
        const spec = await res.json();
        spec.servers = [{ url: API_BASE, description: "this app's backend proxy" }];
        const paths = Object.keys(spec.paths ?? {});
        // the backend groups its endpoints with tags; an older backend has none, so fall back to the first path segment
        // after the version prefix (/v1/data/... -> data)
        const area = (p: string) => p.replace(/^\/v\d+(?=\/)/, "").split("/")[1] || "root";
        for (const p of paths) {
          for (const op of Object.values(spec.paths[p]) as { tags?: string[] }[]) if (op && typeof op === "object") op.tags = op.tags?.length ? op.tags : [area(p)];
        }
        const groups = new Map<string, number>();
        for (const p of paths) {
          const first = (Object.values(spec.paths[p])[0] as { tags?: string[] } | undefined)?.tags?.[0] ?? area(p);
          groups.set(first, (groups.get(first) ?? 0) + 1);
        }
        if (gone) return;
        setSummary({ version: spec.info?.version ?? "?", paths: paths.length, groups: [...groups.entries()].sort((a, b) => b[1] - a[1]) });
        if (!SWAGGER_ON) {
          const list: Row[] = [];
          for (const p of paths) {
            for (const [method, op] of Object.entries(spec.paths[p]) as [string, { tags?: string[]; summary?: string }][]) {
              if (op && typeof op === "object" && op.tags) list.push({ group: op.tags[0], method: method.toUpperCase(), path: p, summary: op.summary ?? "" });
            }
          }
          list.sort((a, b) => a.group.localeCompare(b.group) || a.path.localeCompare(b.path));
          setRows(list);
          setState("");
          return;
        }
        const bundle = await loadOnce();
        if (gone || !box.current) return;
        bundle({ spec, domNode: box.current, deepLinking: false, docExpansion: "none", defaultModelsExpandDepth: 0, tryItOutEnabled: false });
        setState("");
      } catch (e) {
        if (!gone) setState((e as Error).message);
      }
    })();
    return () => { gone = true; };
  }, []);
  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-muted">
        Every endpoint of the backend, from its own description (FastAPI). Admins only: with PROCINTEL_DOCS=off the backend
        hides /docs and /openapi.json from the public.
        {summary && <> API version {summary.version}, {summary.paths} paths: {summary.groups.map(([g, n]) => `${g} ${n}`).join(", ")}.</>}
      </p>
      {state && <p className="text-sm text-ink-muted">{state}</p>}
      {!SWAGGER_ON && rows.length > 0 && (
        <div className="max-h-[70vh] overflow-auto rounded-xl border border-line bg-surface p-3 text-xs">
          <p className="mb-2 text-ink-muted">The interactive Swagger page is off: it loads from an outside service (jsDelivr). Build the admin app with NEXT_PUBLIC_SWAGGER_CDN=on to turn it on.</p>
          <ul className="space-y-0.5 font-mono">
            {rows.map((r) => (
              <li key={r.method + r.path}><span className="inline-block w-14 font-semibold">{r.method}</span>{r.path}{r.summary ? <span className="font-sans text-ink-muted"> · {r.summary}</span> : null}</li>
            ))}
          </ul>
        </div>
      )}
      <div ref={box} hidden={!!state || !SWAGGER_ON} className="swagger-box overflow-x-auto rounded-xl border border-line bg-white p-2 text-black" />
    </div>
  );
}
