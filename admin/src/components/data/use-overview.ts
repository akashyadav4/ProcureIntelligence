"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { problemKind, type ProblemKind } from "@/lib/api/client";
import { dataApi, type DataOverview } from "@/lib/api/data";

export const POLL_MS = 5000;

/** The data layer's live state: fetched now, then every POLL_MS while the page is visible (paused in a hidden tab).
 * `refresh` fetches at once, e.g. after starting a check or a sync. */
export function useOverview(enabled = true) {
  const [data, setData] = useState<DataOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<ProblemKind>("other");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const busy = useRef(false);
  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      setData(await dataApi.overview());
      setError(null);
      setUpdatedAt(new Date());
    } catch (e) {
      setError((e as Error).message);
      setErrorKind(problemKind(e));
    } finally {
      busy.current = false;
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const first = setTimeout(refresh, 0);   // the first fetch, outside the effect body (its result sets state)
    const t = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
    const back = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearTimeout(first); clearInterval(t); document.removeEventListener("visibilitychange", back); };
  }, [refresh, enabled]);
  return { data, error, errorKind, updatedAt, refresh };
}
