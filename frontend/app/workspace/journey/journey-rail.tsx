"use client";

import { Check, Circle, CircleDashed, CircleDot, MinusCircle } from "lucide-react";
import type { RailStep, StepState } from "./journey-data";

const icons: Record<StepState, typeof Circle> = { not_started: Circle, in_progress: CircleDot, done: Check, not_applicable: MinusCircle, sampled: CircleDashed };
const labels: Record<StepState, string> = { not_started: "Not started", in_progress: "In progress", done: "Done by you", not_applicable: "Does not apply", sampled: "Sampled by the Bank" };

export function JourneyRail({ steps, current, onSelect }: { steps: RailStep[]; current: number; onSelect: (step: number) => void }) {
  return <nav aria-label="Journey steps" className="journey-rail">
    <ol>
      {steps.map((step) => {
        const Icon = icons[step.status];
        return <li key={step.step}>
          <button type="button" aria-current={step.step === current ? "step" : undefined} data-status={step.status} title={step.reason || labels[step.status]}
            onClick={() => onSelect(step.step)}>
            <Icon size={16} aria-hidden="true" />
            <span className="journey-rail-title"><span className="journey-rail-number">{step.step}</span> {step.title}</span>
            <span className="journey-rail-status">{labels[step.status]}{step.openFindings > 0 ? ` · ${step.openFindings} open` : ""}</span>
          </button>
        </li>;
      })}
    </ol>
  </nav>;
}
