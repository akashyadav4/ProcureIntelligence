"use client";

import { useEffect, useState } from "react";
import { messageOf } from "@/lib/api-client";
import { briefSchema, send } from "../shared/contract";

/* The contract finds a brief by its own ID and a plan does not name it, so this asks for the plan's brief by creating it.
   The backend must return the brief a plan already has. One request per plan is kept, so a page never asks twice. */
const asked = new Map<string, Promise<string>>();

export function useBriefId(planId: string) {
  const [state, setState] = useState<{ planId: string; id?: string; error?: string }>({ planId });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    const request = asked.get(planId) ?? send("POST", "briefs", briefSchema, { plan_id: planId }).then(({ data }) => data.id);
    asked.set(planId, request);
    request.then(
      (id) => { if (current) setState({ planId, id }); },
      (error) => { asked.delete(planId); if (current) setState({ planId, error: messageOf(error) }); },
    );
    return () => { current = false; };
  }, [planId, attempt]);
  const known = state.planId === planId ? state : { planId };
  return { id: known.id, error: known.error, retry: () => { setState({ planId }); setAttempt((value) => value + 1); } };
}
