// Settings the server-side routes under app/api read, in one place. Set them in the environment (frontend/.env.local for
// `npm run dev`, the container's environment otherwise); frontend/.env.example lists every variable.

// Default: the hosted demo backend, so a deployment that sets nothing behaves as before.
const HOSTED_API_URL = "https://procintel-demo.vercel.app/api/backend";

/** The backend the app talks to, without a trailing slash: PROCINTEL_API_URL, e.g. http://127.0.0.1:8100 for a local one. */
export function apiUrl(fallback = HOSTED_API_URL): string {
  return (process.env.PROCINTEL_API_URL?.trim() || fallback).replace(/\/+$/, "");
}

/** The bearer token the server sends to that backend (a local backend: its PROCINTEL_API_TOKEN). */
export function apiToken(): string | undefined {
  return process.env.PROCINTEL_MONITORING_TOKEN?.trim() || undefined;
}

/** The backend that holds the specialist journey records (rule checks, signed briefs). They live in the PRISM backend's own journey database, which the hosted demo backend does not have: PROCINTEL_JOURNEY_API_URL, default the local API. */
export function journeyApiUrl(): string {
  return (process.env.PROCINTEL_JOURNEY_API_URL?.trim() || "http://127.0.0.1:8100").replace(/\/+$/, "");
}

/** The bearer token for that backend: PROCINTEL_JOURNEY_TOKEN, else the monitoring token. */
export function journeyToken(): string | undefined {
  return process.env.PROCINTEL_JOURNEY_TOKEN?.trim() || apiToken();
}
