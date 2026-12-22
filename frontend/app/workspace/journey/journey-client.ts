"use client";

import { useCallback, useEffect, useState } from "react";

export class JourneyError extends Error {
  constructor(message: string, readonly status: number, readonly body: unknown) {
    super(message);
  }
}

export function journeyUrl(path: string, id?: string, query: Record<string, string | undefined> = {}): string {
  const params = new URLSearchParams();
  if (id) params.set("id", id);
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
  return "/api/journey/" + path + (params.size ? "?" + params : "");
}

async function answer<T>(response: Response): Promise<T> {
  const text = await response.text();
  let body: unknown;
  try { body = text ? JSON.parse(text) : undefined; } catch { body = undefined; }
  if (!response.ok) {
    const message = (body as { error?: string; message?: string } | undefined)?.error ?? (body as { message?: string } | undefined)?.message ?? "The request failed. Try again.";
    throw new JourneyError(message, response.status, body);
  }
  return body as T;
}

/** Send a file to be read; nothing is saved. */
export async function journeyUpload<T>(path: string, id: string, file: File): Promise<T> {
  const body = new FormData();
  body.set("file", file);
  return answer<T>(await fetch(journeyUrl(path, id), { method: "POST", headers: { Accept: "application/json" }, body, cache: "no-store" }));
}

export async function journeyRequest<T>(method: "GET" | "PUT" | "POST" | "PATCH", path: string, options: { id?: string; query?: Record<string, string | undefined>; body?: unknown } = {}): Promise<T> {
  const response = await fetch(journeyUrl(path, options.id, options.query), {
    method,
    headers: { Accept: "application/json", ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });
  return answer<T>(response);
}

/** Load one journey resource. A 404 is not an error: nothing is saved yet (`empty`). `reload` fetches again. */
export function useJourney<T>(path: string | null, id: string, query?: Record<string, string | undefined>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; same: string; data?: T; error?: string; empty?: boolean }>();
  const key = (path ? journeyUrl(path, id, query) : "") + "#" + attempt;
  const same = path ? journeyUrl(path, id) : "";
  useEffect(() => {
    if (!path) return;
    let live = true;
    journeyRequest<T>("GET", path, { id, query })
      .then((data) => live && setResult({ key, same, data }))
      .catch((error: unknown) => {
        if (!live) return;
        if (error instanceof JourneyError && error.status === 404) setResult({ key, same, empty: true });
        else setResult({ key, same, error: error instanceof Error ? error.message : "Could not load. Try again." });
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const current = result?.key === key ? result : undefined;
  // while a reload or a changed option (the review route) is under way, keep showing the last answer for the same package: a panel must not unmount and
  // lose what the specialist typed
  const shown = current ?? (result?.same === same ? result : undefined);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { data: shown?.data, error: shown?.error, empty: !!shown?.empty, loading: !!path && !shown, reload };
}
