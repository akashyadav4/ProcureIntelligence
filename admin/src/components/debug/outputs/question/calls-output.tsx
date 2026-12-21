"use client";

// Stages whose output is the language-model calls they made: Question (clarifying and rewording the question) and
// LLM (the answer, exactly as the model wrote it).
import type { LlmCall } from "@/lib/api/debug";
import { LlmCalls } from "../llm-calls";
import type { OutputProps } from "../types";
import { useItems } from "../use-items";
import { ProblemNote } from "@/components/ui/empty-state";

export function CallsOutput({ run, stage }: OutputProps) {
  const { items, error } = useItems<LlmCall>(run.run_id, stage.id, stage.started);
  if (error) return <ProblemNote message={error} />;
  if (!items) return <p className="text-sm text-ink-muted">Loading…</p>;
  return <LlmCalls calls={items} empty="No language-model call was made here (the step is off, or no model is set)." />;
}
