"use client";

import { useEffect, useRef, useState } from "react";

type Result<T> = { data: T; error?: never } | { data?: never; error: string };

export function useMonitoring<T extends object>(endpoint: string | null, timeoutMs = 25_000) {
  const [attempt, setAttempt] = useState(0);
  const bypassCache = useRef(false);
  const [result, setResult] = useState<{ endpoint: string; attempt: number; value: Result<T> }>();

  useEffect(() => {
    if (!endpoint) return;
    const path = endpoint;
    const controller = new AbortController();
    const cache = bypassCache.current ? "reload" : "default";
    bypassCache.current = false;

    async function load() {
      try {
        const response = await fetch("/api/monitoring" + path, {
          headers: { Accept: "application/json" },
          cache,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body?.message ?? "Could not load monitoring data. Try again.");
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          throw new Error("The monitoring API returned an unreadable response.");
        }
        if (!controller.signal.aborted) setResult({ endpoint: path, attempt, value: { data: body } });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ endpoint: path, attempt, value: {
          error: error instanceof Error && !(error instanceof TypeError) && !(error instanceof DOMException)
            ? error.message
            : "Could not load monitoring data. Try again.",
        } });
      }
    }

    void load();
    return () => controller.abort();
  }, [endpoint, attempt, timeoutMs]);

  const value = result?.endpoint === endpoint && result.attempt === attempt ? result.value : undefined;
  function retry() {
    bypassCache.current = true;
    setAttempt((value) => value + 1);
  }

  return { data: value?.data, error: value?.error, retry };
}
