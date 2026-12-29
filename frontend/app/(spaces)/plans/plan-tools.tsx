"use client";

import { Download, Info, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Plan, PlanStep } from "@/app/workspace/planning/plan-data";
import { messageOf } from "@/lib/api-client";
import { askUrl, at, exportSchema, finish, guidanceSchema, read, send, useContract } from "../shared/contract";
import styles from "../shared/spaces.module.css";

/** Ask about a plan, or download it as a Word file. */
export function PlanTools({ plan }: { plan: Plan }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string; done?: boolean }>({});
  async function download() {
    if (state.busy) return;
    setState({ busy: true });
    try {
      const { data } = await send("POST", `workspace/plans/${at(plan.id)}/export`, exportSchema, { format: "docx" });
      const { id } = await finish(data, () => read(`exports/${at(data.id)}`, exportSchema));
      const link = document.createElement("a");
      link.href = `/api/contract/exports/${at(id)}/file`;
      link.download = `${plan.name.replace(/[^\p{L}\p{N} -]/gu, "").trim() || "plan"}.docx`;
      link.click();
      setState({ done: true });
    } catch (error) {
      setState({ error: messageOf(error) });
    }
  }
  return (
    <div className={`${styles.row} mt-4`}>
      <Button asChild variant="outline"><Link href={askUrl(`About plan ${plan.name} (${plan.id}): `)}><MessagesSquare aria-hidden="true" />Ask about this plan</Link></Button>
      <Button type="button" variant="outline" aria-disabled={state.busy} onClick={download}><Download aria-hidden="true" />{state.busy ? "Preparing…" : "Download Word file"}</Button>
      <p role="status" className={styles.saved}>{state.done ? "Downloaded." : ""}</p>
      {state.error ? <p role="alert" className="font-semibold text-(--wb-error)">{state.error}</p> : null}
    </div>
  );
}

/** The rule for a phase and a short example. Nothing shows when the backend has none. */
export function Guidance({ planId, step }: { planId: string; step: PlanStep }) {
  const { data } = useContract(`guidance?context=plan.${step}&plan_id=${at(planId)}`, guidanceSchema);
  return data ? <div className={styles.notice}><Info size={16} aria-hidden="true" /><div><strong>{data.rule}</strong><p>{data.help}</p></div></div> : null;
}
