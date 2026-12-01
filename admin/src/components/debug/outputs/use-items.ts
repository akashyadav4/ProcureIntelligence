"use client";

// A finished stage's outputs, fetched once per run, stage and finish (re-fetched after a reset and a new run of it).
// The answer is stored with the request it answers, so a stale answer is never shown for another stage.
import { useEffect, useState } from "react";
import { debugApi } from "@/lib/api/debug";

interface Loaded<T> { key: string; items: T[] | null; error: string | null }

export function useItems<T>(runId: string, stage: string, finishedAt: string | null | undefined) {
  const key = `${runId}/${stage}/${finishedAt ?? ""}`;
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  useEffect(() => {
    let live = true;
    debugApi.items<T>(runId, stage)
      .then((r) => live && setLoaded({ key, items: r.items, error: null }))
      .catch((e) => live && setLoaded({ key, items: null, error: (e as Error).message }));
    return () => { live = false; };
  }, [key, runId, stage]);
  const current = loaded?.key === key ? loaded : null;
  return { items: current?.items ?? null, error: current?.error ?? null };
}
