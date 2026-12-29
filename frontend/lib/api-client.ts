"use client";

import { useCallback, useEffect, useState } from "react";
import type { z } from "zod";

/* Reads and changes data through this app's own API routes. Every reply is checked against its schema. */
export class ApiError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export async function callApi<T>(url: string, schema: z.ZodType<T>, init?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store", ...init });
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ApiError("offline", "PRISM could not be reached. Check your connection and try again.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 412) throw new ApiError("changed", "Someone changed this after you opened it. Load the latest version, then make your change again.");
    throw new ApiError(body?.code ?? "error", body?.detail ?? body?.title ?? "Something went wrong. Try again.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError("unreadable", "The data could not be read. Try again.");
  return { data: parsed.data, etag: response.headers.get("ETag") ?? undefined };
}

export const sending = (method: "POST" | "PATCH" | "PUT" | "DELETE", body: unknown = {}, etag?: string): RequestInit => ({
  method, headers: { "Content-Type": "application/json", ...(etag && { "If-Match": etag }) }, body: JSON.stringify(body),
});

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again.");

type Loaded<T> = { url: string; data?: T; etag?: string; error?: ApiError };

/** Loads one resource, or nothing when there is no address yet. `version` loads it again and keeps the old data on screen until the new data arrives. */
export function useApi<T>(address: string | null, schema: z.ZodType<T>, version: string | number = "") {
  const url = address ?? "";
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded<T>>();

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    callApi(url, schema, { signal: controller.signal }).then(
      ({ data, etag }) => { if (!controller.signal.aborted) setLoaded({ url, data, etag }); },
      (error) => { if (!controller.signal.aborted) setLoaded({ url, error: error instanceof ApiError ? error : new ApiError("error", "Something went wrong. Try again.") }); },
    );
    return () => controller.abort();
  }, [url, schema, version, attempt]);

  const retry = useCallback(() => {
    setLoaded(undefined);
    setAttempt((value) => value + 1);
  }, []);
  const replace = useCallback((data: T, etag?: string) => setLoaded({ url, data, etag }), [url]);
  const current = loaded?.url === url ? loaded : undefined;
  return { data: current?.data, etag: current?.etag, error: current?.error, retry, replace };
}
